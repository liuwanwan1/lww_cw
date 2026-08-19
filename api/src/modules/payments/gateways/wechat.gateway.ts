import { Injectable } from '@nestjs/common';
import { createHmac } from 'crypto';
import { CallbackResult, ChargeResult, CreateChargeInput, PaymentGatewayHandler } from './gateway.types';

@Injectable()
export class WechatGateway implements PaymentGatewayHandler {
  name = 'wechat';

  async createCharge(input: CreateChargeInput): Promise<ChargeResult> {
    const mch = process.env.WECHAT_MCH_ID;
    const appId = process.env.WECHAT_APP_ID;
    if (!mch || !appId) {
      return { extra: { configured: 'false', message: 'WECHAT_NOT_CONFIGURED' } };
    }
    return {
      extra: {
        appId,
        mchId: mch,
        outTradeNo: input.paymentId,
        description: input.subject,
        amount: String(Math.round(Number(input.amount) * 100)),
        notifyUrl: input.notifyUrl,
      },
    };
  }

  async verifyCallback(query: Record<string, string>, rawBody?: string): Promise<CallbackResult> {
    const key = process.env.WECHAT_API_V3_KEY || '';
    if (!rawBody || !key) return { ok: false, txnId: '', amount: '0' };
    const ok = query.signature
      ? createHmac('sha256', key).update(rawBody).digest('hex') === query.signature
      : false;
    try {
      const body = JSON.parse(rawBody) as { id?: string; amount?: { total?: number }; out_trade_no?: string };
      return {
        ok,
        txnId: body.id || '',
        amount: body.amount?.total ? (body.amount.total / 100).toFixed(4) : '0',
        paymentId: body.out_trade_no,
      };
    } catch {
      return { ok: false, txnId: '', amount: '0' };
    }
  }
}
