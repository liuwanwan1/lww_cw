import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import Redis from 'ioredis';
import { eq, money } from '../../common/money';
import { nextInvoiceDateFromDue } from '../../common/expiry.policy';
import { REDIS } from '../../redis/redis.module';
import { PrismaService } from '../../prisma/prisma.service';
import { SequenceService } from '../../common/sequence.service';
import { LedgerService } from '../ledger/ledger.service';
import { OrdersService } from '../orders/orders.service';
import { GatewayRegistry } from './gateways/registry';
import { NotificationsService } from '../notifications/notifications.service';
import { ProvisioningService } from '../provisioning/provisioning.service';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly seq: SequenceService,
    private readonly ledger: LedgerService,
    private readonly orders: OrdersService,
    private readonly gateways: GatewayRegistry,
    private readonly notify: NotificationsService,
    private readonly provision: ProvisioningService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async available() {
    const rows = await this.prisma.paymentGateway.findMany({
      where: { enabled: true },
      orderBy: { sortOrder: 'asc' },
    });
    return rows.map((g) => ({
      name: g.name,
      displayName: g.displayName,
      currencies: g.currencies,
    }));
  }

  async pay(
    clientId: string,
    invoiceId: string,
    gateway: string,
    idempotencyKey?: string,
  ) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: { client: { include: { user: true } }, order: true },
    });
    if (!invoice || invoice.clientId !== clientId) throw new NotFoundException('INVOICE_NOT_FOUND');
    if (invoice.status === 'PAID') return { alreadyPaid: true, invoice };
    if (invoice.status === 'CANCELLED') throw new BadRequestException('INVOICE_CANCELLED');

    const remain = money(invoice.total.toString()).minus(money(invoice.amountPaid.toString()));
    if (!remain.greaterThan(0)) return { alreadyPaid: true, invoice };

    const gwRow = await this.prisma.paymentGateway.findUnique({ where: { name: gateway } });
    if (!gwRow?.enabled) throw new BadRequestException('GATEWAY_DISABLED');

    const key = idempotencyKey || `pay:${invoiceId}:${gateway}:${remain.toFixed(4)}`;
    try {
      const lock = await this.redis.set(`lock:${key}`, '1', 'EX', 30, 'NX');
      if (!lock) throw new BadRequestException('PAYMENT_IN_PROGRESS');
    } catch (e) {
      if (e instanceof BadRequestException) throw e;
    }

    try {
      if (gateway === 'balance') {
        return this.payWithBalance(invoice, key);
      }
      const paymentNo = await this.seq.next('payment');
      const payment = await this.prisma.payment.create({
        data: {
          paymentNo,
          clientId,
          invoiceId,
          gateway,
          amount: remain.toFixed(4),
          currency: invoice.currency,
          status: 'PENDING',
          idempotencyKey: key,
        },
      });
      const handler = this.gateways.get(gateway);
      const app = process.env.APP_URL || 'http://localhost:5173';
      const api = process.env.API_URL || 'http://localhost:3000';
      const prefix = process.env.API_PREFIX || 'api/v1';
      const charge = await handler.createCharge({
        paymentId: payment.id,
        invoiceId: invoice.id,
        invoiceNo: invoice.invoiceNo,
        amount: remain.toFixed(2),
        currency: invoice.currency,
        subject: `Invoice ${invoice.invoiceNo}`,
        returnUrl: `${app}/invoices/${invoice.id}`,
        notifyUrl: `${api}/${prefix}/payments/callback/${gateway}`,
        clientEmail: invoice.client.user.email,
      });
      return { payment, charge, invoice };
    } finally {
      try {
        await this.redis.del(`lock:${key}`);
      } catch {
        /* ignore */
      }
    }
  }

  private async payWithBalance(
    invoice: Prisma.InvoiceGetPayload<{ include: { client: { include: { user: true } }; order: true } }>,
    idempotencyKey: string,
  ) {
    const remain = money(invoice.total.toString()).minus(money(invoice.amountPaid.toString()));
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${invoice.id} FOR UPDATE`;
      await this.ledger.post(
        {
          clientId: invoice.clientId,
          type: 'PAYMENT',
          direction: 'OUT',
          amount: remain.toFixed(4),
          currency: invoice.currency,
          description: `支付账单 ${invoice.invoiceNo}`,
          idempotencyKey: `ledger:${idempotencyKey}`,
          referenceType: 'invoice',
          referenceId: invoice.id,
        },
        tx,
      );
      const paymentNo = await this.seq.next('payment', tx);
      await tx.payment.create({
        data: {
          paymentNo,
          clientId: invoice.clientId,
          invoiceId: invoice.id,
          gateway: 'balance',
          gatewayTxnId: `bal_${invoice.id}`,
          amount: remain.toFixed(4),
          currency: invoice.currency,
          status: 'SUCCESS',
          idempotencyKey,
          paidAt: new Date(),
        },
      });
      await this.markInvoicePaid(tx, invoice.id, remain.toFixed(4));
    });
    await this.afterPaid(invoice.id);
    return { alreadyPaid: false, gateway: 'balance', invoice: await this.prisma.invoice.findUnique({ where: { id: invoice.id } }) };
  }

  async confirmMock(clientId: string, invoiceId: string) {
    if (process.env.NODE_ENV === 'production' && process.env.MOCK_PAY_ENABLED !== 'true') {
      throw new BadRequestException('MOCK_DISABLED');
    }
    const invoice = await this.prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!invoice || invoice.clientId !== clientId) throw new NotFoundException('INVOICE_NOT_FOUND');
    const payment = await this.prisma.payment.findFirst({
      where: { invoiceId, gateway: 'mock', status: 'PENDING' },
    });
    const txnId = `mock_${invoiceId}_${Date.now()}`;
    await this.applyGatewaySuccess({
      paymentId: payment?.id,
      invoiceId,
      txnId,
      amount: money(invoice.total.toString()).minus(money(invoice.amountPaid.toString())).toFixed(4),
      gateway: 'mock',
    });
    return { ok: true };
  }

  async handleCallback(gateway: string, query: Record<string, string>, rawBody?: string, headers?: Record<string, string>) {
    const handler = this.gateways.get(gateway);
    const verified = await handler.verifyCallback(query, rawBody, headers);
    if (!verified.ok) throw new BadRequestException('CALLBACK_INVALID');
    await this.applyGatewaySuccess({
      paymentId: verified.paymentId,
      invoiceId: verified.invoiceId,
      txnId: verified.txnId,
      amount: verified.amount,
      gateway,
      raw: query,
    });
    return { ok: true };
  }

  async applyGatewaySuccess(input: {
    paymentId?: string;
    invoiceId?: string;
    txnId: string;
    amount: string;
    gateway: string;
    raw?: unknown;
  }) {
    const dup = await this.prisma.payment.findFirst({
      where: { gateway: input.gateway, gatewayTxnId: input.txnId, status: 'SUCCESS' },
    });
    if (dup) return dup;

    let payment = input.paymentId
      ? await this.prisma.payment.findUnique({ where: { id: input.paymentId } })
      : null;
    if (!payment && input.invoiceId) {
      payment = await this.prisma.payment.findFirst({
        where: { invoiceId: input.invoiceId, gateway: input.gateway, status: 'PENDING' },
      });
    }
    const invoiceId = payment?.invoiceId || input.invoiceId;
    if (!invoiceId) throw new BadRequestException('INVOICE_MISSING');
    const invoice = await this.prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    if (!eq(money(input.amount), money(invoice.total.toString()).minus(money(invoice.amountPaid.toString())))) {
      if (money(input.amount).lessThan(invoice.total.toString())) {
        // allow overpay check only: underpay rejected unless exactly remaining
        const remain = money(invoice.total.toString()).minus(money(invoice.amountPaid.toString()));
        if (!eq(input.amount, remain.toFixed(4)) && !eq(input.amount, remain.toFixed(2))) {
          throw new BadRequestException('AMOUNT_MISMATCH');
        }
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${invoice.id} FOR UPDATE`;
      const fresh = await tx.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
      if (fresh.status === 'PAID') return;
      if (payment) {
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: 'SUCCESS',
            gatewayTxnId: input.txnId,
            paidAt: new Date(),
            rawNotify: input.raw as Prisma.InputJsonValue,
          },
        });
      } else {
        const paymentNo = await this.seq.next('payment', tx);
        await tx.payment.create({
          data: {
            paymentNo,
            clientId: invoice.clientId,
            invoiceId: invoice.id,
            gateway: input.gateway,
            gatewayTxnId: input.txnId,
            amount: money(input.amount).toFixed(4),
            currency: invoice.currency,
            status: 'SUCCESS',
            idempotencyKey: `${input.gateway}:${input.txnId}`,
            paidAt: new Date(),
            rawNotify: input.raw as Prisma.InputJsonValue,
          },
        });
      }
      await this.markInvoicePaid(tx, invoice.id, money(input.amount).toFixed(4));
    });
    await this.afterPaid(invoice.id);
  }

  private async markInvoicePaid(tx: Prisma.TransactionClient, invoiceId: string, amount: string) {
    const inv = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    const paid = money(inv.amountPaid.toString()).plus(money(amount));
    const total = money(inv.total.toString());
    const status = paid.greaterThanOrEqualTo(total) ? 'PAID' : 'PARTIALLY_PAID';
    await tx.invoice.update({
      where: { id: invoiceId },
      data: {
        amountPaid: paid.toFixed(4),
        status,
        paidAt: status === 'PAID' ? new Date() : inv.paidAt,
        credit: inv.credit,
      },
    });
    const order = await tx.order.findUnique({ where: { invoiceId } });
    if (order && status === 'PAID') {
      await this.orders.fulfillPaidOrder(order.id, tx);
    }
    const items = await tx.invoiceItem.findMany({ where: { invoiceId, serviceId: { not: null } } });
    for (const item of items) {
      if (item.serviceId && item.periodEnd) {
        await tx.service.update({
          where: { id: item.serviceId },
          data: {
            status: 'ACTIVE',
            nextDueDate: item.periodEnd,
            nextInvoiceDate: nextInvoiceDateFromDue(item.periodEnd, 7),
          },
        });
      }
    }
  }

  private async afterPaid(invoiceId: string) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: { client: { include: { user: true } }, order: { include: { services: true } }, items: true },
    });
    if (!invoice || invoice.status !== 'PAID') return;
    await this.notify.sendEmail(invoice.client.user.email, 'invoice.paid', {
      invoiceNo: invoice.invoiceNo,
      total: invoice.total.toString(),
    });
    if (invoice.type === 'RENEW' || invoice.type === 'UPGRADE') {
      for (const item of invoice.items) {
        if (item.serviceId) await this.provision.enqueue(item.serviceId, 'UNSUSPEND');
      }
    }
    if (invoice.order) {
      await this.provision.enqueuePending(invoice.order.id);
      if (invoice.order.affiliateId) {
        const aff = await this.prisma.affiliate.findUnique({ where: { id: invoice.order.affiliateId } });
        if (aff) {
          const amount = money(invoice.total.toString()).mul(aff.commissionRate.toString()).div(100).toFixed(4);
          const exists = await this.prisma.affiliateCommission.findFirst({
            where: { orderId: invoice.order.id },
          });
          if (!exists) {
            await this.prisma.affiliateCommission.create({
              data: {
                affiliateId: aff.id,
                orderId: invoice.order.id,
                amount,
                status: 'PENDING',
              },
            });
          }
        }
      }
    }
  }
}
