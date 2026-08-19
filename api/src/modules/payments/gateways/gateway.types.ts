export type CreateChargeInput = {
  paymentId: string;
  invoiceId: string;
  invoiceNo: string;
  amount: string;
  currency: string;
  subject: string;
  returnUrl: string;
  notifyUrl: string;
  clientEmail?: string;
};

export type ChargeResult = {
  payUrl?: string;
  qrCode?: string;
  html?: string;
  clientSecret?: string;
  extra?: Record<string, string>;
};

export type CallbackResult = {
  ok: boolean;
  txnId: string;
  amount: string;
  invoiceId?: string;
  paymentId?: string;
};

export interface PaymentGatewayHandler {
  name: string;
  createCharge(input: CreateChargeInput): Promise<ChargeResult>;
  verifyCallback(query: Record<string, string>, rawBody?: string, headers?: Record<string, string>): Promise<CallbackResult>;
}
