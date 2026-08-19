import { Injectable } from '@nestjs/common';
import { createSign, createVerify } from 'crypto';
import { CallbackResult, ChargeResult, CreateChargeInput, PaymentGatewayHandler } from './gateway.types';

function sortQuery(params: Record<string, string>) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== '' && k !== 'sign' && k !== 'sign_type')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
}

@Injectable()
export class AlipayGateway implements PaymentGatewayHandler {
  name = 'alipay';

  async createCharge(input: CreateChargeInput): Promise<ChargeResult> {
    const appId = process.env.ALIPAY_APP_ID;
    const privateKey = process.env.ALIPAY_PRIVATE_KEY;
    if (!appId || !privateKey) {
      return { extra: { configured: 'false', message: 'ALIPAY_NOT_CONFIGURED' } };
    }
    const biz = JSON.stringify({
      out_trade_no: input.paymentId,
      total_amount: Number(input.amount).toFixed(2),
      subject: input.subject,
      product_code: 'FAST_INSTANT_TRADE_PAY',
    });
    const params: Record<string, string> = {
      app_id: appId,
      method: 'alipay.trade.page.pay',
      format: 'JSON',
      charset: 'utf-8',
      sign_type: 'RSA2',
      timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19),
      version: '1.0',
      notify_url: input.notifyUrl,
      return_url: input.returnUrl,
      biz_content: biz,
    };
    const signer = createSign('RSA-SHA256');
    signer.update(sortQuery(params), 'utf8');
    params.sign = signer.sign(privateKey.includes('BEGIN') ? privateKey : `-----BEGIN PRIVATE KEY-----\n${privateKey}\n-----END PRIVATE KEY-----`, 'base64');
    const url = `https://openapi.alipay.com/gateway.do?${new URLSearchParams(params).toString()}`;
    return { payUrl: url };
  }

  async verifyCallback(query: Record<string, string>): Promise<CallbackResult> {
    const pub = process.env.ALIPAY_PUBLIC_KEY;
    if (!pub) return { ok: false, txnId: '', amount: '0' };
    const sign = query.sign;
    const content = sortQuery(query);
    const verify = createVerify('RSA-SHA256');
    verify.update(content, 'utf8');
    const pem = pub.includes('BEGIN') ? pub : `-----BEGIN PUBLIC KEY-----\n${pub}\n-----END PUBLIC KEY-----`;
    const ok = verify.verify(pem, sign, 'base64') && query.trade_status === 'TRADE_SUCCESS';
    return {
      ok,
      txnId: query.trade_no,
      amount: query.total_amount,
      paymentId: query.out_trade_no,
    };
  }
}
