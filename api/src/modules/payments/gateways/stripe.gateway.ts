import { Injectable } from '@nestjs/common';
import axios from 'axios';
import { createHmac } from 'crypto';
import { CallbackResult, ChargeResult, CreateChargeInput, PaymentGatewayHandler } from './gateway.types';

@Injectable()
export class StripeGateway implements PaymentGatewayHandler {
  name = 'stripe';

  async createCharge(input: CreateChargeInput): Promise<ChargeResult> {
    const secret = process.env.STRIPE_SECRET_KEY;
    if (!secret) return { extra: { configured: 'false', message: 'STRIPE_NOT_CONFIGURED' } };
    const params = new URLSearchParams({
      mode: 'payment',
      success_url: input.returnUrl,
      cancel_url: input.returnUrl,
      'line_items[0][price_data][currency]': input.currency.toLowerCase(),
      'line_items[0][price_data][product_data][name]': input.subject,
      'line_items[0][price_data][unit_amount]': String(Math.round(Number(input.amount) * 100)),
      'line_items[0][quantity]': '1',
      client_reference_id: input.paymentId,
      'metadata[paymentId]': input.paymentId,
      'metadata[invoiceId]': input.invoiceId,
    });
    const { data } = await axios.post('https://api.stripe.com/v1/checkout/sessions', params, {
      auth: { username: secret, password: '' },
    });
    return { payUrl: data.url, extra: { sessionId: data.id } };
  }

  async verifyCallback(query: Record<string, string>, rawBody?: string, headers?: Record<string, string>): Promise<CallbackResult> {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!rawBody || !secret) return { ok: false, txnId: '', amount: '0' };
    const sig = headers?.['stripe-signature'] || query.signature || '';
    const parts = Object.fromEntries(sig.split(',').map((p) => p.split('=')));
    const signed = `${parts.t}.${rawBody}`;
    const expected = createHmac('sha256', secret).update(signed).digest('hex');
    const ok = expected === parts.v1;
    const body = JSON.parse(rawBody) as {
      type?: string;
      data?: { object?: { id?: string; amount_total?: number; metadata?: { paymentId?: string; invoiceId?: string } } };
    };
    const obj = body.data?.object;
    return {
      ok: ok && body.type === 'checkout.session.completed',
      txnId: obj?.id || '',
      amount: obj?.amount_total ? (obj.amount_total / 100).toFixed(4) : '0',
      paymentId: obj?.metadata?.paymentId,
      invoiceId: obj?.metadata?.invoiceId,
    };
  }
}
