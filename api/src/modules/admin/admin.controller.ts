import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { BillingCycle, ProductType } from '@prisma/client';
import { hash } from 'bcryptjs';
import { RequirePermissions, Roles } from '../../common/decorators/auth.decorators';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { PrismaService } from '../../prisma/prisma.service';
import { AdminService } from './admin.service';
import { SettingsService } from '../settings/settings.service';
import { LedgerService } from '../ledger/ledger.service';
import { CronService } from '../cron/cron.service';
import { ProvisioningService } from '../provisioning/provisioning.service';
import { TicketsService } from '../tickets/tickets.service';
import { AffiliatesService } from '../affiliates/affiliates.service';
import { KycService } from '../kyc/kyc.service';
import { SequenceService } from '../../common/sequence.service';
import { money } from '../../common/money';

@ApiTags('admin')
@Controller('admin')
@UseGuards(PermissionsGuard)
@Roles('super_admin', 'finance', 'support', 'ops')
export class AdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly admin: AdminService,
    private readonly settings: SettingsService,
    private readonly ledger: LedgerService,
    private readonly cron: CronService,
    private readonly provision: ProvisioningService,
    private readonly tickets: TicketsService,
    private readonly affiliates: AffiliatesService,
    private readonly kyc: KycService,
    private readonly seq: SequenceService,
  ) {}

  @Get('dashboard')
  dashboard(@Query('from') from?: string, @Query('to') to?: string) {
    const end = to ? new Date(to) : new Date();
    const start = from ? new Date(from) : new Date(end.getTime() - 30 * 86400000);
    return this.admin.dashboard(start, end);
  }

  @Get('reports/revenue')
  revenue(@Query('from') from?: string, @Query('to') to?: string) {
    const end = to ? new Date(to) : new Date();
    const start = from ? new Date(from) : new Date(end.getTime() - 30 * 86400000);
    return this.admin.revenueReport(start, end);
  }

  @Get('product-groups')
  groups() {
    return this.prisma.productGroup.findMany({ include: { products: true }, orderBy: { sortOrder: 'asc' } });
  }

  @Post('product-groups')
  @RequirePermissions('products.write')
  createGroup(@Body() body: { name: string; slug: string; headline?: string; description?: string; sortOrder?: number }) {
    return this.prisma.productGroup.create({ data: body });
  }

  @Patch('product-groups/:id')
  @RequirePermissions('products.write')
  patchGroup(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.prisma.productGroup.update({ where: { id }, data: body as never });
  }

  @Get('products')
  products() {
    return this.prisma.product.findMany({ include: { pricings: true, group: true }, orderBy: { sortOrder: 'asc' } });
  }

  @Post('products')
  @RequirePermissions('products.write')
  createProduct(
    @Body()
    body: {
      groupId: string;
      name: string;
      slug: string;
      type: ProductType;
      description?: string;
      features?: unknown;
      module?: string;
      stock?: number;
      pricings: Array<{ currency: string; cycle: BillingCycle; setupFee?: string; price: string }>;
    },
  ) {
    return this.prisma.product.create({
      data: {
        groupId: body.groupId,
        name: body.name,
        slug: body.slug,
        type: body.type,
        description: body.description,
        features: body.features as object,
        module: body.module || 'mock',
        stock: body.stock,
        pricings: {
          create: body.pricings.map((p) => ({
            currency: p.currency,
            cycle: p.cycle,
            setupFee: p.setupFee || '0',
            price: p.price,
          })),
        },
      },
      include: { pricings: true },
    });
  }

  @Patch('products/:id')
  @RequirePermissions('products.write')
  patchProduct(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.prisma.product.update({ where: { id }, data: body as never });
  }

  @Get('orders')
  orders(@Query('page') page = '1', @Query('status') status?: string) {
    const take = 20;
    const skip = (Number(page) - 1) * take;
    const where = status ? { status: status as never } : {};
    return this.prisma.order.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: 'desc' },
      include: { client: true, items: true, invoice: true },
    });
  }

  @Post('orders/:id/retry-provision')
  @RequirePermissions('orders.write')
  retryOrder(@Param('id') id: string) {
    return this.provision.enqueuePending(id);
  }

  @Get('invoices')
  invoices(@Query('page') page = '1', @Query('status') status?: string) {
    const take = 20;
    const skip = (Number(page) - 1) * take;
    return this.prisma.invoice.findMany({
      where: status ? { status: status as never } : {},
      skip,
      take,
      orderBy: { createdAt: 'desc' },
      include: { client: true },
    });
  }

  @Post('invoices/:id/refund')
  @RequirePermissions('invoices.refund')
  async refund(
    @Param('id') id: string,
    @CurrentUser('id') operatorId: string,
    @Body() body: { amount: string; reason?: string },
  ) {
    const inv = await this.prisma.invoice.findUniqueOrThrow({ where: { id } });
    if (money(body.amount).greaterThan(inv.amountPaid.toString())) throw new BadRequestException('REFUND_EXCEEDS_PAID');
    await this.prisma.$transaction(async (tx) => {
      await tx.refund.create({
        data: {
          invoiceId: id,
          clientId: inv.clientId,
          amount: body.amount,
          reason: body.reason,
          status: 'SUCCESS',
          operatorId,
        },
      });
    });
    await this.ledger.post({
      clientId: inv.clientId,
      type: 'REFUND',
      direction: 'IN',
      amount: body.amount,
      currency: inv.currency,
      description: `退款 ${inv.invoiceNo}`,
      idempotencyKey: `refund:${id}:${body.amount}:${Date.now()}`,
      operatorId,
      referenceType: 'invoice',
      referenceId: id,
    });
    await this.prisma.invoice.update({
      where: { id },
      data: { status: 'REFUNDED' },
    });
    return { ok: true };
  }

  @Get('clients')
  clients(@Query('q') q?: string, @Query('page') page = '1') {
    const take = 20;
    const skip = (Number(page) - 1) * take;
    return this.prisma.client.findMany({
      where: q
        ? {
            OR: [
              { clientNo: { contains: q } },
              { contactName: { contains: q } },
              { user: { email: { contains: q } } },
            ],
          }
        : {},
      skip,
      take,
      include: { user: { select: { email: true, status: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Get('clients/:id')
  client(@Param('id') id: string) {
    return this.prisma.client.findUnique({
      where: { id },
      include: { user: true, services: true, invoices: { take: 10, orderBy: { createdAt: 'desc' } } },
    });
  }

  @Post('clients/:id/recharge')
  @RequirePermissions('clients.credit')
  async recharge(
    @Param('id') id: string,
    @CurrentUser('id') operatorId: string,
    @Body() body: { amount: string; remark?: string },
  ) {
    const client = await this.prisma.client.findUniqueOrThrow({ where: { id } });
    return this.ledger.post({
      clientId: id,
      type: 'RECHARGE',
      direction: 'IN',
      amount: body.amount,
      currency: client.currency,
      description: body.remark || '后台充值',
      idempotencyKey: `recharge:${id}:${body.amount}:${Date.now()}`,
      operatorId,
    });
  }

  @Patch('clients/:id')
  @RequirePermissions('clients.write')
  patchClient(@Param('id') id: string, @Body() body: { creditLimit?: string; notes?: string; status?: string }) {
    return this.prisma.client.update({
      where: { id },
      data: {
        creditLimit: body.creditLimit,
        notes: body.notes,
        status: body.status as never,
      },
    });
  }

  @Get('services')
  services(@Query('page') page = '1') {
    return this.prisma.service.findMany({
      skip: (Number(page) - 1) * 20,
      take: 20,
      orderBy: { createdAt: 'desc' },
      include: { product: true, client: true },
    });
  }

  @Post('services/:id/:action')
  @RequirePermissions('services.write')
  serviceAction(@Param('id') id: string, @Param('action') action: 'suspend' | 'unsuspend' | 'terminate') {
    return this.provision.enqueue(id, action === 'suspend' ? 'SUSPEND' : action === 'unsuspend' ? 'UNSUSPEND' : 'TERMINATE');
  }

  @Get('servers')
  servers() {
    return this.prisma.server.findMany({ include: { group: true } });
  }

  @Post('servers')
  @RequirePermissions('servers.write')
  createServer(@Body() body: { name: string; module: string; hostname: string; groupId?: string; port?: number }) {
    return this.prisma.server.create({ data: body });
  }

  @Get('gateways')
  gateways() {
    return this.prisma.paymentGateway.findMany();
  }

  @Patch('gateways/:id')
  @RequirePermissions('settings.write')
  patchGateway(@Param('id') id: string, @Body() body: { enabled?: boolean; displayName?: string }) {
    return this.prisma.paymentGateway.update({ where: { id }, data: body });
  }

  @Get('settings')
  getSettings() {
    return this.settings.all();
  }

  @Patch('settings')
  @RequirePermissions('settings.write')
  async patchSettings(@Body() body: Record<string, unknown>) {
    for (const [k, v] of Object.entries(body)) {
      await this.settings.set(k, v, k.split('.')[0]);
    }
    return this.settings.all();
  }

  @Get('cron')
  cronRuns() {
    return this.prisma.cronRun.findMany({ orderBy: { startedAt: 'desc' }, take: 50 });
  }

  @Post('cron/:job')
  @RequirePermissions('settings.write')
  runCron(@Param('job') job: string) {
    if (job === 'renewal') return this.cron.runNamed('manual.renewal', () => this.cron.generateRenewalInvoices());
    if (job === 'suspend') return this.cron.runNamed('manual.suspend', () => this.cron.suspendOverdue());
    if (job === 'terminate') return this.cron.runNamed('manual.terminate', () => this.cron.terminateOverdue());
    if (job === 'provision') return this.cron.runNamed('manual.provision', () => this.provision.retryDueJobs());
    throw new BadRequestException('UNKNOWN_JOB');
  }

  @Get('audit')
  audit(@Query('page') page = '1') {
    return this.prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      skip: (Number(page) - 1) * 50,
      take: 50,
    });
  }

  @Get('tickets')
  adminTickets(@Query('page') page = '1') {
    return this.tickets.list({}, Number(page));
  }

  @Post('tickets/:id/reply')
  ticketReply(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body('message') message: string,
  ) {
    return this.tickets.reply(id, userId, true, message);
  }

  @Get('affiliates')
  affList() {
    return this.prisma.affiliate.findMany({ include: { client: true, commissions: true, withdrawals: true } });
  }

  @Post('affiliates/commissions/:id/approve')
  approveComm(@Param('id') id: string) {
    return this.affiliates.approveCommission(id);
  }

  @Post('affiliates/withdrawals/:id')
  processWd(
    @Param('id') id: string,
    @CurrentUser('id') operatorId: string,
    @Body('status') status: 'APPROVED' | 'REJECTED' | 'PAID',
  ) {
    return this.affiliates.processWithdrawal(id, status, operatorId);
  }

  @Get('kyc')
  kycList() {
    return this.prisma.kycVerification.findMany({ include: { client: true }, orderBy: { createdAt: 'desc' } });
  }

  @Post('kyc/:id/review')
  kycReview(
    @Param('id') id: string,
    @CurrentUser('id') reviewerId: string,
    @Body() body: { status: 'APPROVED' | 'REJECTED'; reason?: string },
  ) {
    return this.kyc.review(id, reviewerId, body.status, body.reason);
  }

  @Get('staff')
  staff() {
    return this.prisma.user.findMany({
      where: { type: 'STAFF' },
      include: { roles: { include: { role: true } } },
    });
  }

  @Post('staff')
  @Roles('super_admin')
  async createStaff(@Body() body: { email: string; password: string; displayName?: string; roleSlug: string }) {
    const role = await this.prisma.role.findUniqueOrThrow({ where: { slug: body.roleSlug } });
    const user = await this.prisma.user.create({
      data: {
        email: body.email.toLowerCase(),
        passwordHash: await hash(body.password, 12),
        type: 'STAFF',
        displayName: body.displayName,
        emailVerifiedAt: new Date(),
      },
    });
    await this.prisma.userRole.create({ data: { userId: user.id, roleId: role.id } });
    return user;
  }

  @Get('roles')
  roles() {
    return this.prisma.role.findMany({ include: { permissions: { include: { permission: true } } } });
  }

  @Get('coupons')
  coupons() {
    return this.prisma.coupon.findMany();
  }

  @Post('coupons')
  @RequirePermissions('products.write')
  createCoupon(
    @Body()
    body: { code: string; type: 'PERCENT' | 'FIXED'; value: string; maxUses?: number; startAt?: string; endAt?: string },
  ) {
    return this.prisma.coupon.create({
      data: {
        code: body.code.toUpperCase(),
        type: body.type,
        value: body.value,
        maxUses: body.maxUses,
        startAt: body.startAt ? new Date(body.startAt) : undefined,
        endAt: body.endAt ? new Date(body.endAt) : undefined,
      },
    });
  }

  @Get('manual-queue')
  queue() {
    return this.prisma.manualQueue.findMany({ orderBy: { createdAt: 'desc' }, take: 100 });
  }

  @Patch('manual-queue/:id')
  closeQueue(@Param('id') id: string, @Body('status') status = 'CLOSED') {
    return this.prisma.manualQueue.update({ where: { id }, data: { status } });
  }

  @Delete('products/:id')
  @RequirePermissions('products.write')
  deleteProduct(@Param('id') id: string) {
    return this.prisma.product.update({ where: { id }, data: { retired: true, hidden: true } });
  }
}
