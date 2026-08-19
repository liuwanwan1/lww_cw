import { Injectable } from '@nestjs/common';
import { CallbackResult, ChargeResult, CreateChargeInput, PaymentGatewayHandler } from './gateway.types';

@Injectable()
export class BalanceGateway implements PaymentGatewayHandler {
  name = 'balance';

  async createCharge(input: CreateChargeInput): Promise<ChargeResult> {
    return { extra: { method: 'balance', paymentId: input.paymentId, invoiceId: input.invoiceId } };
  }

  async verifyCallback(): Promise<CallbackResult> {
    return { ok: false, txnId: '', amount: '0' };
  }
}
