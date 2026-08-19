import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { decideExpiryAction, shouldGenerateRenewalInvoice } from '../../common/expiry.policy';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { ServicesService } from '../services/services.service';
import { ProvisioningService } from '../provisioning/provisioning.service';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class CronService {
  private readonly log = new Logger(CronService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly services: ServicesService,
    private readonly provision: ProvisioningService,
    private readonly notify: NotificationsService,
  ) {}

  @Cron('0 * * * *')
  async hourly() {
    await this.runNamed('hourlyBundle', async () => {
      const gen = await this.generateRenewalInvoices();
      const sus = await this.suspendOverdue();
      const term = await this.terminateOverdue();
      await this.provision.retryDueJobs();
      const recon = await this.reconcilePayments();
      return { ...gen, ...sus, ...term, ...recon };
    });
  }

  async runNamed(jobName: string, fn: () => Promise<unknown>) {
    const startedAt = new Date();
    try {
      const summary = await fn();
      await this.prisma.cronRun.create({
        data: { jobName, startedAt, finishedAt: new Date(), status: 'SUCCESS', summary: summary as object },
      });
      return summary;
    } catch (e: unknown) {
      const error = e instanceof Error ? e.message : String(e);
      this.log.error(error);
      await this.prisma.cronRun.create({
        data: { jobName, startedAt, finishedAt: new Date(), status: 'FAILED', error },
      });
      await this.notify.alert(`Cron 失败: ${jobName}`, error);
      throw e;
    }
  }

  async generateRenewalInvoices() {
    const now = new Date();
    const services = await this.prisma.service.findMany({
      where: { status: { in: ['ACTIVE', 'SUSPENDED'] }, autoRenew: true, nextInvoiceDate: { lte: now } },
      include: { product: true, client: { include: { user: true } } },
    });
    let created = 0;
    for (const svc of services) {
      if (
        !shouldGenerateRenewalInvoice({
          now,
          nextInvoiceDate: svc.nextInvoiceDate,
          status: svc.status,
          autoRenew: svc.autoRenew,
          cycle: svc.cycle,
        })
      ) {
        continue;
      }
      const exists = await this.prisma.invoice.findFirst({
        where: { status: 'UNPAID', type: 'RENEW', items: { some: { serviceId: svc.id } } },
      });
      if (exists) continue;
      const invoice = await this.services.createRenewalInvoice(svc);
      created += 1;
      await this.notify.sendEmail(svc.client.user.email, 'invoice.renew', {
        invoiceNo: invoice.invoiceNo,
        serviceNo: svc.serviceNo,
        total: invoice.total.toString(),
      });
      const daysBefore = await this.settings.getNumber('billing.invoiceDaysBefore');
      await this.prisma.service.update({
        where: { id: svc.id },
        data: { nextInvoiceDate: new Date(svc.nextDueDate.getTime() + 86400000) },
      });
      void daysBefore;
    }
    return { renewalInvoices: created };
  }

  async suspendOverdue() {
    const now = new Date();
    const autoSuspend = await this.settings.getBool('billing.autoSuspend');
    const autoTerminate = await this.settings.getBool('billing.autoTerminate');
    const suspendAfterDays = await this.settings.getNumber('billing.suspendAfterDays');
    const terminateAfterDays = await this.settings.getNumber('billing.terminateAfterDays');
    const services = await this.prisma.service.findMany({
      where: { status: { in: ['ACTIVE', 'SUSPENDED'] }, nextDueDate: { lte: now } },
      include: { client: { include: { user: true } } },
    });
    let suspended = 0;
    for (const svc of services) {
      const action = decideExpiryAction({
        now,
        nextDueDate: svc.nextDueDate,
        status: svc.status,
        suspendAfterDays,
        terminateAfterDays,
        autoSuspend,
        autoTerminate,
      });
      if (action === 'suspend') {
        await this.provision.enqueue(svc.id, 'SUSPEND');
        await this.notify.sendEmail(svc.client.user.email, 'service.suspended', { serviceNo: svc.serviceNo });
        suspended += 1;
      } else if (action === 'remind') {
        await this.notify.sendEmail(svc.client.user.email, 'service.overdue', { serviceNo: svc.serviceNo });
        await this.prisma.service.update({
          where: { id: svc.id },
          data: { overdueNotices: { increment: 1 } },
        });
      }
    }
    return { suspended };
  }

  async terminateOverdue() {
    const now = new Date();
    const autoTerminate = await this.settings.getBool('billing.autoTerminate');
    const terminateAfterDays = await this.settings.getNumber('billing.terminateAfterDays');
    const services = await this.prisma.service.findMany({
      where: { status: 'SUSPENDED', nextDueDate: { lte: now } },
    });
    let terminated = 0;
    for (const svc of services) {
      const action = decideExpiryAction({
        now,
        nextDueDate: svc.nextDueDate,
        status: svc.status,
        suspendAfterDays: 0,
        terminateAfterDays,
        autoSuspend: false,
        autoTerminate,
      });
      if (action === 'terminate') {
        await this.provision.enqueue(svc.id, 'TERMINATE');
        terminated += 1;
      }
    }
    return { terminated };
  }

  async reconcilePayments() {
    const stale = await this.prisma.payment.findMany({
      where: { status: 'PENDING', createdAt: { lte: new Date(Date.now() - 24 * 3600 * 1000) } },
      take: 50,
    });
    return { stalePending: stale.length };
  }
}
