import { Injectable } from '@nestjs/common';
import { CallbackResult, ChargeResult, CreateChargeInput, PaymentGatewayHandler } from './gateway.types';

@Injectable()
export class MockGateway implements PaymentGatewayHandler {
  name = 'mock';

  async createCharge(input: CreateChargeInput): Promise<ChargeResult> {
    const app = process.env.APP_URL || 'http://localhost:5173';
    return {
      payUrl: `${app}/pay/mock?invoiceId=${input.invoiceId}&paymentId=${input.paymentId}&amount=${input.amount}`,
      extra: { invoiceId: input.invoiceId, paymentId: input.paymentId },
    };
  }

  async verifyCallback(query: Record<string, string>): Promise<CallbackResult> {
    return {
      ok: query.status === 'SUCCESS',
      txnId: query.txnId || `mock_${query.paymentId}`,
      amount: query.amount,
      invoiceId: query.invoiceId,
      paymentId: query.paymentId,
    };
  }
}
