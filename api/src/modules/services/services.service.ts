import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { BillingCycle } from '@prisma/client';
import { addCycle } from '../../common/billing-cycle';
import { nextInvoiceDateFromDue } from '../../common/expiry.policy';
import { prorateUpgrade } from '../../common/pricing.engine';
import { decrypt, encrypt } from '../../common/crypto';
import { money, toDb } from '../../common/money';
import { PrismaService } from '../../prisma/prisma.service';
import { SequenceService } from '../../common/sequence.service';
import { CatalogService, ConfigSelection } from '../products/catalog.service';
import { SettingsService } from '../settings/settings.service';
import { ProvisioningService } from '../provisioning/provisioning.service';

@Injectable()
export class ServicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly seq: SequenceService,
    private readonly catalog: CatalogService,
    private readonly settings: SettingsService,
    private readonly provision: ProvisioningService,
  ) {}

  async list(clientId: string, page = 1, pageSize = 20) {
    const where = { clientId };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.service.findMany({
        where,
        include: { product: true },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.service.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async detail(id: string, clientId?: string) {
    const svc = await this.prisma.service.findUnique({
      where: { id },
      include: { product: { include: { pricings: true } }, server: true, jobs: { orderBy: { createdAt: 'desc' }, take: 10 } },
    });
    if (!svc || (clientId && svc.clientId !== clientId)) throw new NotFoundException('SERVICE_NOT_FOUND');
    const usage = await this.usage(svc);
    return {
      ...svc,
      password: svc.passwordEnc ? decrypt(svc.passwordEnc) : null,
      usage,
    };
  }

  private async usage(svc: { product: { module: string }; id: string; domain: string | null; username: string | null; passwordEnc: string | null; config: unknown; moduleData: unknown; serviceNo: string; server: { hostname: string; username: string | null; passwordEnc: string | null; accessHash: string | null; port: number | null; secure: boolean; config: unknown } | null }) {
    try {
      const mod = this.provision.getModule(svc.product.module);
      if (!mod.usage) return svc.moduleData;
      return await mod.usage({
        serviceId: svc.id,
        serviceNo: svc.serviceNo,
        domain: svc.domain,
        username: svc.username,
        password: svc.passwordEnc ? decrypt(svc.passwordEnc) : undefined,
        osTemplate: null,
        hostname: svc.domain,
        config: (svc.config as Record<string, unknown>) || {},
        moduleData: (svc.moduleData as Record<string, unknown>) || {},
        productName: '',
        server: null,
      });
    } catch {
      return null;
    }
  }

  async setAutoRenew(id: string, clientId: string, autoRenew: boolean) {
    await this.detail(id, clientId);
    return this.prisma.service.update({ where: { id }, data: { autoRenew } });
  }

  async renew(id: string, clientId: string) {
    const svc = await this.prisma.service.findUnique({
      where: { id },
      include: { product: true, client: true },
    });
    if (!svc || svc.clientId !== clientId) throw new NotFoundException('SERVICE_NOT_FOUND');
    if (svc.cycle === 'ONETIME') throw new BadRequestException('ONETIME_NO_RENEW');
    const existing = await this.prisma.invoice.findFirst({
      where: {
        clientId,
        status: 'UNPAID',
        type: 'RENEW',
        items: { some: { serviceId: id } },
      },
    });
    if (existing) return existing;
    return this.createRenewalInvoice(svc);
  }

  async createRenewalInvoice(svc: {
    id: string;
    clientId: string;
    product: { name: string; taxable: boolean };
    cycle: BillingCycle;
    amount: { toString(): string };
    currency: string;
    nextDueDate: Date;
  }) {
    const periodStart = svc.nextDueDate;
    const periodEnd = addCycle(periodStart, svc.cycle);
    const taxRate = await this.settings.getNumber('billing.taxRate');
    const amount = money(svc.amount.toString());
    const tax = amount.mul(taxRate).div(100);
    const total = amount.plus(tax);
    const invoiceNo = await this.seq.next('invoice');
    return this.prisma.invoice.create({
      data: {
        invoiceNo,
        clientId: svc.clientId,
        status: 'UNPAID',
        type: 'RENEW',
        currency: svc.currency,
        subtotal: toDb(amount),
        tax: toDb(tax),
        total: toDb(total),
        dueDate: periodStart,
        items: {
          create: {
            serviceId: svc.id,
            description: `续费 ${svc.product.name} ${periodStart.toISOString().slice(0, 10)} ~ ${periodEnd.toISOString().slice(0, 10)}`,
            amount: toDb(total),
            taxed: svc.product.taxable,
            type: 'renew',
            periodStart,
            periodEnd,
          },
        },
      },
      include: { items: true },
    });
  }

  async upgrade(
    id: string,
    clientId: string,
    dto: { productId: string; cycle: BillingCycle; config?: ConfigSelection[] },
  ) {
    const svc = await this.prisma.service.findUnique({
      where: { id },
      include: { product: true, client: true },
    });
    if (!svc || svc.clientId !== clientId) throw new NotFoundException('SERVICE_NOT_FOUND');
    const { quote } = await this.catalog.resolveQuote({
      items: [{ productId: dto.productId, cycle: dto.cycle, config: dto.config }],
      currency: svc.currency,
      taxExempt: svc.client.taxExempt,
      isFirstPeriod: false,
    });
    const periodStart = svc.regDate;
    const prorate = prorateUpgrade({
      now: new Date(),
      periodStart,
      nextDueDate: svc.nextDueDate,
      oldRecurring: svc.amount.toString(),
      newRecurring: quote.recurring,
    });
    const due = money(prorate.due);
    const invoiceNo = await this.seq.next('invoice');
    const invoice = await this.prisma.$transaction(async (tx) => {
      const inv = await tx.invoice.create({
        data: {
          invoiceNo,
          clientId,
          status: due.greaterThan(0) ? 'UNPAID' : 'PAID',
          type: 'UPGRADE',
          currency: svc.currency,
          subtotal: due.abs().toFixed(4),
          total: due.greaterThan(0) ? due.toFixed(4) : '0.0000',
          dueDate: new Date(),
          paidAt: due.greaterThan(0) ? null : new Date(),
          items: {
            create: {
              serviceId: svc.id,
              description: `升降配差价 credit=${prorate.credit} debit=${prorate.debit}`,
              amount: due.toFixed(4),
              type: 'upgrade',
            },
          },
        },
      });
      await tx.service.update({
        where: { id: svc.id },
        data: {
          productId: dto.productId,
          cycle: dto.cycle,
          amount: quote.recurring,
          config: dto.config as object,
        },
      });
      if (!due.greaterThan(0) && due.abs().greaterThan(0)) {
        // credit remaining to balance
      }
      return inv;
    });
    if (due.greaterThan(0)) return { invoice, prorate, needPay: true };
    await this.provision.enqueue(svc.id, 'UPGRADE', { productId: dto.productId });
    return { invoice, prorate, needPay: false };
  }

  async power(id: string, clientId: string, action: 'reboot' | 'start' | 'shutdown') {
    await this.detail(id, clientId);
    const map = { reboot: 'REBOOT', start: 'START', shutdown: 'SHUTDOWN' } as const;
    await this.prisma.serviceAction.create({ data: { serviceId: id, type: map[action] as never, status: 'QUEUED' } });
    return this.provision.enqueue(id, map[action]);
  }

  async reinstall(id: string, clientId: string, osTemplate: string) {
    await this.detail(id, clientId);
    await this.prisma.serviceAction.create({
      data: { serviceId: id, type: 'REINSTALL', status: 'QUEUED', payload: { osTemplate } },
    });
    return this.provision.enqueue(id, 'REINSTALL', { osTemplate });
  }

  async resetPassword(id: string, clientId: string, password: string) {
    await this.detail(id, clientId);
    await this.prisma.service.update({ where: { id }, data: { passwordEnc: encrypt(password) } });
    return this.provision.enqueue(id, 'PASSWORD', { password });
  }

  async adminAction(id: string, action: 'suspend' | 'unsuspend' | 'terminate') {
    const map = { suspend: 'SUSPEND', unsuspend: 'UNSUSPEND', terminate: 'TERMINATE' } as const;
    return this.provision.enqueue(id, map[action]);
  }

  async applyRenewalPaid(serviceId: string, periodEnd: Date) {
    const daysBefore = await this.settings.getNumber('billing.invoiceDaysBefore');
    return this.prisma.service.update({
      where: { id: serviceId },
      data: {
        status: 'ACTIVE',
        nextDueDate: periodEnd,
        nextInvoiceDate: nextInvoiceDateFromDue(periodEnd, daysBefore),
      },
    });
  }
}
