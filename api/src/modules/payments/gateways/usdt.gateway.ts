import { Injectable } from '@nestjs/common';
import { CallbackResult, ChargeResult, CreateChargeInput, PaymentGatewayHandler } from './gateway.types';

@Injectable()
export class UsdtGateway implements PaymentGatewayHandler {
  name = 'usdt';

  async createCharge(input: CreateChargeInput): Promise<ChargeResult> {
    const address = process.env.USDT_TRC20_ADDRESS || '';
    return {
      extra: {
        network: 'TRC20',
        address,
        amount: Number(input.amount).toFixed(2),
        memo: input.paymentId.slice(-8),
        paymentId: input.paymentId,
      },
    };
  }

  async verifyCallback(query: Record<string, string>): Promise<CallbackResult> {
    return {
      ok: query.status === 'SUCCESS',
      txnId: query.txid || '',
      amount: query.amount || '0',
      paymentId: query.paymentId,
    };
  }
}
