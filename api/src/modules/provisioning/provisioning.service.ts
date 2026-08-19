import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Prisma, ProvisionAction } from '@prisma/client';
import { encrypt, decrypt } from '../../common/crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ServerModule, ProvisionContext, ModuleResult } from './modules/types';
import { MockServerModule } from './modules/mock.module';
import { ProxmoxModule } from './modules/proxmox.module';
import { SolusvmModule } from './modules/solusvm.module';
import { CpanelModule, DirectAdminModule } from './modules/cpanel.module';

@Injectable()
export class ProvisioningService implements OnModuleInit {
  private readonly log = new Logger(ProvisioningService.name);
  private readonly modules = new Map<string, ServerModule>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly notify: NotificationsService,
    private readonly mock: MockServerModule,
    private readonly proxmox: ProxmoxModule,
    private readonly solus: SolusvmModule,
    private readonly cpanel: CpanelModule,
    private readonly da: DirectAdminModule,
  ) {}

  onModuleInit() {
    for (const m of [this.mock, this.proxmox, this.solus, this.cpanel, this.da]) {
      this.modules.set(m.name, m);
    }
  }

  getModule(name: string) {
    return this.modules.get(name) || this.mock;
  }

  async enqueuePending(orderId: string) {
    const jobs = await this.prisma.provisionJob.findMany({
      where: { status: { in: ['PENDING', 'FAILED'] }, service: { orderId } },
    });
    for (const job of jobs) {
      await this.processJob(job.id);
    }
  }

  async processJob(jobId: string) {
    const job = await this.prisma.provisionJob.findUnique({
      where: { id: jobId },
      include: {
        service: { include: { product: true, server: true, client: { include: { user: true } } } },
      },
    });
    if (!job) return;
    if (job.status === 'SUCCESS') return;
    if (job.attempts >= job.maxAttempts) {
      await this.failToManual(job.id, job.lastError || 'MAX_ATTEMPTS');
      return;
    }
    await this.prisma.provisionJob.update({
      where: { id: job.id },
      data: { status: 'PROCESSING', attempts: { increment: 1 } },
    });
    try {
      const result = await this.runAction(job.action, job.service, (job.payload as Record<string, unknown>) || {});
      if (!result.success) throw new Error(result.message || 'MODULE_FAILED');
      const passwordEnc = result.password ? encrypt(result.password) : job.service.passwordEnc;
      await this.prisma.$transaction([
        this.prisma.provisionJob.update({
          where: { id: job.id },
          data: { status: 'SUCCESS', result: result as Prisma.InputJsonValue, lastError: null },
        }),
        this.prisma.service.update({
          where: { id: job.serviceId },
          data: {
            status:
              job.action === 'CREATE' || job.action === 'UNSUSPEND'
                ? 'ACTIVE'
                : job.action === 'SUSPEND'
                  ? 'SUSPENDED'
                  : job.action === 'TERMINATE'
                    ? 'TERMINATED'
                    : job.service.status,
            username: result.username || job.service.username,
            passwordEnc,
            dedicatedIp: result.dedicatedIp || job.service.dedicatedIp,
            assignedIps: result.assignedIps || job.service.assignedIps || undefined,
            moduleData: {
              ...((job.service.moduleData as Record<string, string>) || {}),
              ...(result.moduleData || {}),
            } as Prisma.InputJsonValue,
            serverId: job.service.serverId || (await this.pickServer(job.service.product.serverGroupId, job.service.product.module)),
          },
        }),
      ]);
      if (job.action === 'CREATE') {
        const order = job.service.orderId
          ? await this.prisma.order.findUnique({ where: { id: job.service.orderId }, include: { services: true } })
          : null;
        if (order && order.services.every((s) => s.status === 'ACTIVE' || s.id === job.serviceId)) {
          await this.prisma.order.update({
            where: { id: order.id },
            data: { status: 'ACTIVE', provisionedAt: new Date() },
          });
        }
        await this.notify.sendEmail(job.service.client.user.email, 'service.created', {
          serviceNo: job.service.serviceNo,
          ip: result.dedicatedIp || '',
          username: result.username || '',
          password: result.password || '',
        });
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      this.log.error(msg);
      const attempts = job.attempts + 1;
      const backoffMin = Math.min(60, 2 ** attempts);
      await this.prisma.provisionJob.update({
        where: { id: job.id },
        data: {
          status: 'FAILED',
          lastError: msg,
          nextRetryAt: new Date(Date.now() + backoffMin * 60 * 1000),
        },
      });
      if (attempts >= job.maxAttempts) {
        await this.failToManual(job.id, msg);
      }
    }
  }

  async retryDueJobs() {
    const jobs = await this.prisma.provisionJob.findMany({
      where: {
        status: 'FAILED',
        nextRetryAt: { lte: new Date() },
        attempts: { lt: 5 },
      },
      take: 20,
    });
    for (const j of jobs) await this.processJob(j.id);
    const pending = await this.prisma.provisionJob.findMany({
      where: { status: 'PENDING' },
      take: 20,
    });
    for (const j of pending) await this.processJob(j.id);
  }

  async enqueue(serviceId: string, action: ProvisionAction, payload?: Record<string, unknown>) {
    const job = await this.prisma.provisionJob.upsert({
      where: { idempotencyKey: `${action}:${serviceId}:${JSON.stringify(payload || {})}` },
      create: {
        serviceId,
        action,
        payload: payload as object,
        idempotencyKey: `${action}:${serviceId}:${JSON.stringify(payload || {})}`,
      },
      update: { status: 'PENDING', nextRetryAt: new Date(), lastError: null },
    });
    await this.processJob(job.id);
    return job;
  }

  private async failToManual(jobId: string, error: string) {
    const job = await this.prisma.provisionJob.findUnique({ where: { id: jobId } });
    if (!job) return;
    await this.prisma.manualQueue.create({
      data: {
        type: 'PROVISION_FAILED',
        referenceId: job.serviceId,
        title: `开通失败 ${job.action}`,
        detail: error,
      },
    });
    await this.prisma.order.updateMany({
      where: { services: { some: { id: job.serviceId } }, status: 'PROVISIONING' },
      data: { status: 'FAILED', failReason: error },
    });
    await this.notify.alert('开通失败', `job=${jobId} service=${job.serviceId} ${error}`);
  }

  private async pickServer(groupId: string | null, moduleName: string) {
    const server = await this.prisma.server.findFirst({
      where: {
        active: true,
        module: moduleName,
        ...(groupId ? { groupId } : {}),
      },
    });
    return server?.id;
  }

  private async runAction(
    action: ProvisionAction,
    service: {
      id: string;
      serviceNo: string;
      domain: string | null;
      username: string | null;
      passwordEnc: string | null;
      config: unknown;
      moduleData: unknown;
      product: { name: string; module: string };
      server: {
        hostname: string;
        username: string | null;
        passwordEnc: string | null;
        accessHash: string | null;
        port: number | null;
        secure: boolean;
        config: unknown;
      } | null;
    },
    payload: Record<string, unknown>,
  ): Promise<ModuleResult> {
    const mod = this.getModule(service.product.module);
    const ctx: ProvisionContext = {
      serviceId: service.id,
      serviceNo: service.serviceNo,
      domain: service.domain,
      username: service.username,
      password: payload['password']
        ? String(payload['password'])
        : service.passwordEnc
          ? decrypt(service.passwordEnc)
          : undefined,
      osTemplate: payload['osTemplate'] ? String(payload['osTemplate']) : undefined,
      hostname: payload['hostname'] ? String(payload['hostname']) : service.domain,
      config: (service.config as Record<string, unknown>) || {},
      moduleData: (service.moduleData as Record<string, unknown>) || {},
      productName: service.product.name,
      server: service.server
        ? {
            hostname: service.server.hostname,
            username: service.server.username,
            password: service.server.passwordEnc ? decrypt(service.server.passwordEnc) : null,
            accessHash: service.server.accessHash,
            port: service.server.port,
            secure: service.server.secure,
            config: (service.server.config as Record<string, unknown>) || null,
          }
        : null,
    };
    switch (action) {
      case 'CREATE':
        return mod.createAccount(ctx);
      case 'SUSPEND':
        return mod.suspendAccount(ctx);
      case 'UNSUSPEND':
        return mod.unsuspendAccount(ctx);
      case 'TERMINATE':
        return mod.terminateAccount(ctx);
      case 'REINSTALL':
        return mod.reinstall(ctx);
      case 'REBOOT':
        return mod.reboot(ctx);
      case 'SHUTDOWN':
        return mod.shutdown(ctx);
      case 'START':
        return mod.boot(ctx);
      case 'PASSWORD':
        return mod.changePassword(ctx);
      case 'UPGRADE':
        return mod.changePackage(ctx);
      default:
        return { success: false, message: 'UNKNOWN_ACTION' };
    }
  }
}
