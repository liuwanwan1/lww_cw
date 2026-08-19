import { Injectable } from '@nestjs/common';
import axios from 'axios';
import { CallbackResult, ChargeResult, CreateChargeInput, PaymentGatewayHandler } from './gateway.types';

@Injectable()
export class PaypalGateway implements PaymentGatewayHandler {
  name = 'paypal';

  private base() {
    return process.env.PAYPAL_MODE === 'live'
      ? 'https://api-m.paypal.com'
      : 'https://api-m.sandbox.paypal.com';
  }

  private async token() {
    const id = process.env.PAYPAL_CLIENT_ID;
    const secret = process.env.PAYPAL_CLIENT_SECRET;
    if (!id || !secret) return null;
    const { data } = await axios.post(
      `${this.base()}/v1/oauth2/token`,
      'grant_type=client_credentials',
      { auth: { username: id, password: secret } },
    );
    return data.access_token as string;
  }

  async createCharge(input: CreateChargeInput): Promise<ChargeResult> {
    const token = await this.token();
    if (!token) return { extra: { configured: 'false', message: 'PAYPAL_NOT_CONFIGURED' } };
    const { data } = await axios.post(
      `${this.base()}/v2/checkout/orders`,
      {
        intent: 'CAPTURE',
        purchase_units: [
          {
            reference_id: input.paymentId,
            amount: { currency_code: input.currency, value: Number(input.amount).toFixed(2) },
          },
        ],
        application_context: { return_url: input.returnUrl, cancel_url: input.returnUrl },
      },
      { headers: { Authorization: `Bearer ${token}` } },
    );
    const approve = (data.links || []).find((l: { rel: string }) => l.rel === 'approve');
    return { payUrl: approve?.href, extra: { orderId: data.id } };
  }

  async verifyCallback(query: Record<string, string>): Promise<CallbackResult> {
    const token = await this.token();
    if (!token || !query.token) return { ok: false, txnId: '', amount: '0' };
    const { data } = await axios.post(
      `${this.base()}/v2/checkout/orders/${query.token}/capture`,
      {},
      { headers: { Authorization: `Bearer ${token}` } },
    );
    const cap = data.purchase_units?.[0]?.payments?.captures?.[0];
    return {
      ok: data.status === 'COMPLETED',
      txnId: cap?.id || data.id,
      amount: cap?.amount?.value || '0',
      paymentId: data.purchase_units?.[0]?.reference_id,
    };
  }
}
