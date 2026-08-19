import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { BillingCycle, KycType, TicketPriority } from '@prisma/client';
import type { Request, Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthService } from '../auth/auth.service';
import { OrdersService } from '../orders/orders.service';
import { InvoicesService } from '../invoices/invoices.service';
import { PaymentsService } from '../payments/payments.service';
import { ServicesService } from '../services/services.service';
import { TicketsService } from '../tickets/tickets.service';
import { AffiliatesService } from '../affiliates/affiliates.service';
import { KycService } from '../kyc/kyc.service';
import { PrismaService } from '../../prisma/prisma.service';
import { CatalogService } from '../products/catalog.service';

@ApiTags('client')
@Controller()
export class ClientController {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly invoices: InvoicesService,
    private readonly payments: PaymentsService,
    private readonly services: ServicesService,
    private readonly tickets: TicketsService,
    private readonly affiliates: AffiliatesService,
    private readonly kyc: KycService,
    private readonly catalog: CatalogService,
  ) {}

  @Get('me')
  me(@CurrentUser('id') userId: string) {
    return this.auth.me(userId);
  }

  @Patch('me')
  async patchMe(
    @CurrentUser('id') userId: string,
    @Body() body: { contactName?: string; companyName?: string; address?: string; phone?: string },
  ) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { client: true } });
    if (body.phone) await this.prisma.user.update({ where: { id: userId }, data: { phone: body.phone } });
    if (user.client) {
      await this.prisma.client.update({
        where: { id: user.client.id },
        data: {
          contactName: body.contactName,
          companyName: body.companyName,
          address: body.address,
        },
      });
    }
    return this.auth.me(userId);
  }

  @Get('me/ledger')
  async ledger(@CurrentUser('clientId') clientId: string, @Query('page') page = '1') {
    const take = 20;
    const skip = (Number(page) - 1) * take;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.ledgerEntry.findMany({ where: { clientId }, orderBy: { createdAt: 'desc' }, skip, take }),
      this.prisma.ledgerEntry.count({ where: { clientId } }),
    ]);
    return { items, total, page: Number(page), pageSize: take };
  }

  @Get('me/notifications')
  notifications(@CurrentUser('id') userId: string) {
    return this.prisma.inAppNotification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 50 });
  }

  @Post('me/notifications/:id/read')
  readNotif(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.prisma.inAppNotification.updateMany({
      where: { id, userId },
      data: { readAt: new Date() },
    });
  }

  @Post('me/kyc')
  submitKyc(
    @CurrentUser('clientId') clientId: string,
    @Body()
    body: {
      type: KycType;
      realName?: string;
      idType?: string;
      idNumber?: string;
      companyName?: string;
      businessLicense?: string;
      legalPerson?: string;
    },
  ) {
    return this.kyc.submit(clientId, body);
  }

  @Get('me/kyc')
  myKyc(@CurrentUser('clientId') clientId: string) {
    return this.kyc.mine(clientId);
  }

  @Post('client/orders')
  createOrder(
    @CurrentUser('clientId') clientId: string,
    @Req() req: Request,
    @Body()
    body: {
      items: Array<{
        productId: string;
        cycle: BillingCycle;
        qty?: number;
        config?: Array<{ optionId: string; valueId: string; qty?: number }>;
        hostname?: string;
        osTemplate?: string;
        domain?: string;
      }>;
      couponCode?: string;
      affiliateCode?: string;
    },
  ) {
    return this.orders.create(clientId, { ...body, ip: req.ip });
  }

  @Get('client/orders')
  listOrders(@CurrentUser('clientId') clientId: string, @Query('page') page = '1') {
    return this.orders.list(clientId, Number(page));
  }

  @Get('client/orders/:id')
  orderDetail(@CurrentUser('clientId') clientId: string, @Param('id') id: string) {
    return this.orders.detail(id, clientId);
  }

  @Post('client/orders/:id/cancel')
  cancelOrder(@CurrentUser('clientId') clientId: string, @Param('id') id: string) {
    return this.orders.cancel(id, clientId);
  }

  @Get('client/invoices')
  listInvoices(@CurrentUser('clientId') clientId: string, @Query('page') page = '1') {
    return this.invoices.list({ clientId }, Number(page));
  }

  @Get('client/invoices/:id')
  invoiceDetail(@CurrentUser('clientId') clientId: string, @Param('id') id: string) {
    return this.invoices.detail(id, clientId);
  }

  @Get('client/invoices/:id/pdf')
  async invoicePdf(
    @CurrentUser('clientId') clientId: string,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const buf = await this.invoices.pdf(id, clientId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=invoice-${id}.pdf`);
    res.send(buf);
  }

  @Get('client/gateways')
  gateways() {
    return this.payments.available();
  }

  @Post('client/invoices/:id/pay')
  pay(
    @CurrentUser('clientId') clientId: string,
    @Param('id') id: string,
    @Body() body: { gateway: string },
    @Req() req: Request,
  ) {
    return this.payments.pay(clientId, id, body.gateway, req.header('idempotency-key'));
  }

  @Post('client/payments/mock/confirm')
  mockPay(@CurrentUser('clientId') clientId: string, @Body('invoiceId') invoiceId: string) {
    return this.payments.confirmMock(clientId, invoiceId);
  }

  @Post('client/coupons/preview')
  previewCoupon(
    @Body()
    body: {
      items: Array<{ productId: string; cycle: BillingCycle; config?: Array<{ optionId: string; valueId: string; qty?: number }> }>;
      couponCode: string;
    },
  ) {
    return this.catalog.resolveQuote(body);
  }

  @Get('client/services')
  listServices(@CurrentUser('clientId') clientId: string, @Query('page') page = '1') {
    return this.services.list(clientId, Number(page));
  }

  @Get('client/services/:id')
  serviceDetail(@CurrentUser('clientId') clientId: string, @Param('id') id: string) {
    return this.services.detail(id, clientId);
  }

  @Post('client/services/:id/renew')
  renew(@CurrentUser('clientId') clientId: string, @Param('id') id: string) {
    return this.services.renew(id, clientId);
  }

  @Post('client/services/:id/upgrade')
  upgrade(
    @CurrentUser('clientId') clientId: string,
    @Param('id') id: string,
    @Body() body: { productId: string; cycle: BillingCycle; config?: Array<{ optionId: string; valueId: string; qty?: number }> },
  ) {
    return this.services.upgrade(id, clientId, body);
  }

  @Post('client/services/:id/power')
  power(
    @CurrentUser('clientId') clientId: string,
    @Param('id') id: string,
    @Body('action') action: 'reboot' | 'start' | 'shutdown',
  ) {
    return this.services.power(id, clientId, action);
  }

  @Post('client/services/:id/reinstall')
  reinstall(
    @CurrentUser('clientId') clientId: string,
    @Param('id') id: string,
    @Body('osTemplate') osTemplate: string,
  ) {
    return this.services.reinstall(id, clientId, osTemplate);
  }

  @Post('client/services/:id/password')
  password(
    @CurrentUser('clientId') clientId: string,
    @Param('id') id: string,
    @Body('password') password: string,
  ) {
    return this.services.resetPassword(id, clientId, password);
  }

  @Patch('client/services/:id/auto-renew')
  autoRenew(
    @CurrentUser('clientId') clientId: string,
    @Param('id') id: string,
    @Body('autoRenew') autoRenew: boolean,
  ) {
    return this.services.setAutoRenew(id, clientId, autoRenew);
  }

  @Get('client/tickets/departments')
  departments() {
    return this.tickets.departments();
  }

  @Get('client/tickets')
  listTickets(@CurrentUser('clientId') clientId: string, @Query('page') page = '1') {
    return this.tickets.list({ clientId }, Number(page));
  }

  @Post('client/tickets')
  createTicket(
    @CurrentUser('clientId') clientId: string,
    @CurrentUser('id') userId: string,
    @Body()
    body: { departmentId: string; subject: string; message: string; serviceId?: string; priority?: TicketPriority },
  ) {
    return this.tickets.create(clientId, userId, body);
  }

  @Get('client/tickets/:id')
  ticketDetail(@CurrentUser('clientId') clientId: string, @Param('id') id: string) {
    return this.tickets.detail(id, clientId);
  }

  @Post('client/tickets/:id/reply')
  ticketReply(
    @CurrentUser('clientId') clientId: string,
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body('message') message: string,
  ) {
    return this.tickets.reply(id, userId, false, message, clientId);
  }

  @Post('client/tickets/:id/close')
  closeTicket(@CurrentUser('clientId') clientId: string, @Param('id') id: string) {
    return this.tickets.close(id, clientId);
  }

  @Get('client/affiliate')
  affiliate(@CurrentUser('clientId') clientId: string) {
    return this.affiliates.mine(clientId);
  }

  @Post('client/affiliate/withdraw')
  withdraw(
    @CurrentUser('clientId') clientId: string,
    @Body() body: { amount: string; method: string; account: string },
  ) {
    return this.affiliates.withdraw(clientId, body.amount, body.method, body.account);
  }
}
