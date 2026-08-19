import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { money } from '../../common/money';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async dashboard(from: Date, to: Date) {
    const paid = await this.prisma.invoice.findMany({
      where: { status: 'PAID', paidAt: { gte: from, lte: to } },
      select: { total: true, paidAt: true, currency: true },
    });
    const revenue = paid.reduce((s, i) => s.plus(i.total.toString()), money(0));
    const orders = await this.prisma.order.groupBy({
      by: ['status'],
      where: { createdAt: { gte: from, lte: to } },
      _count: true,
    });
    const clientsNew = await this.prisma.client.count({ where: { createdAt: { gte: from, lte: to } } });
    const clientsTotal = await this.prisma.client.count();
    const due = await this.prisma.service.findMany({
      where: { status: { in: ['ACTIVE', 'SUSPENDED'] }, nextDueDate: { gte: from, lte: to } },
      select: { id: true, status: true },
    });
    const renewed = await this.prisma.invoice.count({
      where: { type: 'RENEW', status: 'PAID', paidAt: { gte: from, lte: to } },
    });
    const renewalRate = due.length ? Number(renewed) / due.length : 0;
    const byDay: Record<string, string> = {};
    for (const inv of paid) {
      const d = inv.paidAt!.toISOString().slice(0, 10);
      byDay[d] = money(byDay[d] || 0).plus(inv.total.toString()).toFixed(2);
    }
    const ticketsOpen = await this.prisma.ticket.count({ where: { status: { not: 'CLOSED' } } });
    const provisionFailed = await this.prisma.manualQueue.count({ where: { status: 'OPEN' } });
    return {
      revenue: revenue.toFixed(2),
      orders,
      clientsNew,
      clientsTotal,
      renewalRate,
      revenueByDay: Object.entries(byDay).map(([date, amount]) => ({ date, amount })),
      ticketsOpen,
      provisionFailed,
      invoicesPaid: paid.length,
    };
  }

  async revenueReport(from: Date, to: Date) {
    const invoices = await this.prisma.invoice.findMany({
      where: { status: 'PAID', paidAt: { gte: from, lte: to } },
      include: { items: true },
    });
    const byType: Record<string, string> = {};
    for (const inv of invoices) {
      byType[inv.type] = money(byType[inv.type] || 0).plus(inv.total.toString()).toFixed(2);
    }
    return { byType, count: invoices.length };
  }
}
