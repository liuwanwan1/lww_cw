import { Injectable, OnModuleInit } from '@nestjs/common';
import { PaymentGatewayHandler } from './gateway.types';
import { MockGateway } from './mock.gateway';
import { BalanceGateway } from './balance.gateway';
import { AlipayGateway } from './alipay.gateway';
import { WechatGateway } from './wechat.gateway';
import { StripeGateway } from './stripe.gateway';
import { PaypalGateway } from './paypal.gateway';
import { UsdtGateway } from './usdt.gateway';

@Injectable()
export class GatewayRegistry implements OnModuleInit {
  private readonly map = new Map<string, PaymentGatewayHandler>();

  constructor(
    private readonly mock: MockGateway,
    private readonly balance: BalanceGateway,
    private readonly alipay: AlipayGateway,
    private readonly wechat: WechatGateway,
    private readonly stripe: StripeGateway,
    private readonly paypal: PaypalGateway,
    private readonly usdt: UsdtGateway,
  ) {}

  onModuleInit() {
    for (const g of [this.mock, this.balance, this.alipay, this.wechat, this.stripe, this.paypal, this.usdt]) {
      this.map.set(g.name, g);
    }
  }

  get(name: string) {
    const g = this.map.get(name);
    if (!g) throw new Error(`GATEWAY_NOT_FOUND:${name}`);
    return g;
  }

  list() {
    return [...this.map.values()];
  }
}
