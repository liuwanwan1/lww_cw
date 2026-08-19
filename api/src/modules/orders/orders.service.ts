import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BillingCycle, Prisma } from '@prisma/client';
import { addCycle } from '../../common/billing-cycle';
import { nextInvoiceDateFromDue } from '../../common/expiry.policy';
import { PrismaService } from '../../prisma/prisma.service';
import { SequenceService } from '../../common/sequence.service';
import { SettingsService } from '../settings/settings.service';
import { CatalogService, ConfigSelection } from '../products/catalog.service';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly seq: SequenceService,
    private readonly settings: SettingsService,
    private readonly catalog: CatalogService,
    private readonly notify: NotificationsService,
  ) {}

  async create(
    clientId: string,
    dto: {
      items: Array<{
        productId: string;
        cycle: BillingCycle;
        qty?: number;
        config?: ConfigSelection[];
        hostname?: string;
        osTemplate?: string;
        password?: string;
        domain?: string;
      }>;
      couponCode?: string;
      affiliateCode?: string;
      ip?: string;
    },
  ) {
    const client = await this.prisma.client.findUniqueOrThrow({
      where: { id: clientId },
      include: { user: true },
    });
    if (await this.settings.getBool('billing.requireKycToOrder')) {
      if (client.kycStatus !== 'APPROVED') throw new BadRequestException('KYC_REQUIRED');
    }
    const requireEmail = await this.settings.getBool('auth.requireEmailVerified');
    if (requireEmail && !client.user.emailVerifiedAt) throw new BadRequestException('EMAIL_UNVERIFIED');

    for (const item of dto.items) {
      const product = await this.prisma.product.findUniqueOrThrow({ where: { id: item.productId } });
      if (product.stock != null && product.stock < (item.qty || 1)) {
        throw new BadRequestException('OUT_OF_STOCK');
      }
      if (product.requireKyc && client.kycStatus !== 'APPROVED') {
        throw new BadRequestException('KYC_REQUIRED');
      }
    }

    const { currency, quote } = await this.catalog.resolveQuote({
      items: dto.items,
      couponCode: dto.couponCode,
      currency: client.currency,
      taxExempt: client.taxExempt,
      isFirstPeriod: true,
    });

    let couponId: string | undefined;
    if (dto.couponCode) {
      const c = await this.prisma.coupon.findUnique({ where: { code: dto.couponCode.toUpperCase() } });
      couponId = c?.id;
      if (c?.oncePerClient) {
        const used = await this.prisma.couponUsage.count({ where: { couponId: c.id, clientId } });
        if (used > 0) throw new BadRequestException('COUPON_ALREADY_USED');
      }
    }

    let affiliateId = client.referredById;
    if (dto.affiliateCode) {
      const aff = await this.prisma.affiliate.findUnique({ where: { code: dto.affiliateCode } });
      if (aff) affiliateId = aff.id;
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const invoiceNo = await this.seq.next('invoice', tx);
      const invoice = await tx.invoice.create({
        data: {
          invoiceNo,
          clientId,
          status: 'UNPAID',
          type: 'NEW',
          currency,
          subtotal: quote.subtotal,
          discount: quote.discount,
          tax: quote.tax,
          total: quote.total,
          dueDate: new Date(),
        },
      });
      const orderNo = await this.seq.next('order', tx);
      const order = await tx.order.create({
        data: {
          orderNo,
          clientId,
          status: 'PENDING_PAYMENT',
          currency,
          subtotal: quote.subtotal,
          discount: quote.discount,
          tax: quote.tax,
          total: quote.total,
          couponId,
          invoiceId: invoice.id,
          ip: dto.ip,
          affiliateId,
        },
      });
      for (let i = 0; i < dto.items.length; i += 1) {
        const item = dto.items[i];
        const q = quote.lines[i];
        const product = await tx.product.findUniqueOrThrow({ where: { id: item.productId } });
        await tx.orderItem.create({
          data: {
            orderId: order.id,
            productId: item.productId,
            cycle: item.cycle,
            qty: item.qty || 1,
            setupFee: q.setupFee,
            unitPrice: q.unitPrice,
            discount: q.discount,
            tax: q.tax,
            total: q.total,
            config: item.config as object,
            hostname: item.hostname,
            osTemplate: item.osTemplate,
            domain: item.domain,
          },
        });
        await tx.invoiceItem.create({
          data: {
            invoiceId: invoice.id,
            description: `${product.name} (${item.cycle})`,
            amount: q.total,
            taxed: product.taxable,
            type: 'new',
          },
        });
        if (product.stock != null) {
          await tx.product.update({
            where: { id: product.id },
            data: { stock: { decrement: item.qty || 1 } },
          });
        }
      }
      if (couponId) {
        await tx.coupon.update({ where: { id: couponId }, data: { usedCount: { increment: 1 } } });
        await tx.couponUsage.create({
          data: { couponId, clientId, orderId: order.id, amount: quote.discount },
        });
      }
      return { order, invoice };
    });

    await this.notify.sendEmail(client.user.email, 'invoice.created', {
      invoiceNo: result.invoice.invoiceNo,
      total: quote.total,
      name: client.contactName || client.user.email,
    });
    await this.notify.inApp(
      client.userId,
      '新账单待支付',
      `账单 ${result.invoice.invoiceNo} 金额 ${quote.total} ${currency}`,
      `/invoices/${result.invoice.id}`,
    );
    return this.detail(result.order.id, clientId);
  }

  async detail(id: string, clientId?: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: { items: { include: { product: true } }, invoice: true },
    });
    if (!order) throw new NotFoundException('ORDER_NOT_FOUND');
    if (clientId && order.clientId !== clientId) throw new NotFoundException('ORDER_NOT_FOUND');
    return order;
  }

  async list(clientId: string, page = 1, pageSize = 20) {
    const where = { clientId };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { items: true, invoice: true },
      }),
      this.prisma.order.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async cancel(id: string, clientId: string) {
    const order = await this.detail(id, clientId);
    if (order.status !== 'PENDING_PAYMENT') throw new BadRequestException('ORDER_NOT_CANCELLABLE');
    await this.prisma.$transaction([
      this.prisma.order.update({ where: { id }, data: { status: 'CANCELLED' } }),
      this.prisma.invoice.update({
        where: { id: order.invoiceId! },
        data: { status: 'CANCELLED' },
      }),
    ]);
    return this.detail(id, clientId);
  }

  async fulfillPaidOrder(orderId: string, tx: Prisma.TransactionClient) {
    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { items: { include: { product: true, service: true } }, client: true },
    });
    const daysBefore = Number(
      (await tx.systemSetting.findUnique({ where: { key: 'billing.invoiceDaysBefore' } }))?.value ?? 7,
    );
    const now = new Date();
    const services: Array<{ id: string }> = [];
    for (const item of order.items) {
      if (item.service) continue;
      const serviceNo = await this.seq.next('service', tx);
      const nextDue = addCycle(now, item.cycle);
      const svc = await tx.service.create({
        data: {
          serviceNo,
          clientId: order.clientId,
          productId: item.productId,
          orderId: order.id,
          orderItemId: item.id,
          status: 'PENDING',
          domain: item.hostname || item.domain,
          cycle: item.cycle,
          amount: item.unitPrice,
          setupFee: item.setupFee,
          currency: order.currency,
          regDate: now,
          nextDueDate: nextDue,
          nextInvoiceDate: nextInvoiceDateFromDue(nextDue, daysBefore),
          config: item.config as object,
        },
      });
      await tx.provisionJob.create({
        data: {
          serviceId: svc.id,
          action: 'CREATE',
          idempotencyKey: `CREATE:${svc.id}`,
          payload: { osTemplate: item.osTemplate, hostname: item.hostname },
        },
      });
      services.push(svc);
    }
    await tx.order.update({
      where: { id: order.id },
      data: { status: 'PROVISIONING', paidAt: now },
    });
    return services;
  }
}
