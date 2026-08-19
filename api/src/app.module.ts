import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { RedisModule } from './redis/redis.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { PermissionsGuard } from './common/guards/permissions.guard';
import { AuditInterceptor } from './common/interceptors/audit.interceptor';
import { SequenceService } from './common/sequence.service';
import { SettingsService } from './modules/settings/settings.service';
import { NotificationsService } from './modules/notifications/notifications.service';
import { LedgerService } from './modules/ledger/ledger.service';
import { AuthService } from './modules/auth/auth.service';
import { AuthController } from './modules/auth/auth.controller';
import { CatalogService } from './modules/products/catalog.service';
import { CatalogController } from './modules/products/catalog.controller';
import { OrdersService } from './modules/orders/orders.service';
import { PaymentsService } from './modules/payments/payments.service';
import { GatewayRegistry } from './modules/payments/gateways/registry';
import { MockGateway } from './modules/payments/gateways/mock.gateway';
import { BalanceGateway } from './modules/payments/gateways/balance.gateway';
import { AlipayGateway } from './modules/payments/gateways/alipay.gateway';
import { WechatGateway } from './modules/payments/gateways/wechat.gateway';
import { StripeGateway } from './modules/payments/gateways/stripe.gateway';
import { PaypalGateway } from './modules/payments/gateways/paypal.gateway';
import { UsdtGateway } from './modules/payments/gateways/usdt.gateway';
import { InvoicesService } from './modules/invoices/invoices.service';
import { ServicesService } from './modules/services/services.service';
import { ProvisioningService } from './modules/provisioning/provisioning.service';
import { MockServerModule } from './modules/provisioning/modules/mock.module';
import { ProxmoxModule } from './modules/provisioning/modules/proxmox.module';
import { SolusvmModule } from './modules/provisioning/modules/solusvm.module';
import { CpanelModule, DirectAdminModule } from './modules/provisioning/modules/cpanel.module';
import { CronService } from './modules/cron/cron.service';
import { TicketsService } from './modules/tickets/tickets.service';
import { AffiliatesService } from './modules/affiliates/affiliates.service';
import { KycService } from './modules/kyc/kyc.service';
import { AdminService } from './modules/admin/admin.service';
import { ClientController } from './modules/client/client.controller';
import { AdminController } from './modules/admin/admin.controller';
import { PublicController } from './modules/health/public.controller';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env', '../.env'] }),
    PrismaModule,
    RedisModule,
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: Number(process.env.THROTTLE_TTL || 60) * 1000, limit: Number(process.env.THROTTLE_LIMIT || 120) }],
    }),
    JwtModule.register({
      global: true,
      secret: process.env.JWT_ACCESS_SECRET || 'dev-access',
      signOptions: { expiresIn: '15m' },
    }),
  ],
  controllers: [AuthController, CatalogController, ClientController, AdminController, PublicController],
  providers: [
    SequenceService,
    SettingsService,
    NotificationsService,
    LedgerService,
    AuthService,
    CatalogService,
    OrdersService,
    PaymentsService,
    InvoicesService,
    ServicesService,
    ProvisioningService,
    CronService,
    TicketsService,
    AffiliatesService,
    KycService,
    AdminService,
    GatewayRegistry,
    MockGateway,
    BalanceGateway,
    AlipayGateway,
    WechatGateway,
    StripeGateway,
    PaypalGateway,
    UsdtGateway,
    MockServerModule,
    ProxmoxModule,
    SolusvmModule,
    CpanelModule,
    DirectAdminModule,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
})
export class AppModule {}
