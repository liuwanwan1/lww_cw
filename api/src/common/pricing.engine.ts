import { D, add, clampNonNegative, money, mul, sub, toDb } from './money';
import type { BillingCycle } from './billing-cycle';

export type CouponInput = {
  type: 'PERCENT' | 'FIXED';
  value: string | number;
  minAmount?: string | number;
  cycles?: BillingCycle[] | null;
  productIds?: string[] | null;
};

export type OptionQuote = {
  optionId: string;
  valueId: string;
  label: string;
  qty: number;
  setupFee: string;
  price: string;
};

export type LineQuoteInput = {
  productId: string;
  productName: string;
  cycle: BillingCycle;
  qty: number;
  setupFee: string;
  price: string;
  options: OptionQuote[];
  taxable: boolean;
};

export type QuoteInput = {
  lines: LineQuoteInput[];
  coupon?: CouponInput | null;
  taxRate?: string | number;
  taxExempt?: boolean;
  isFirstPeriod?: boolean;
};

export type QuoteResult = {
  subtotal: string;
  setupFee: string;
  discount: string;
  tax: string;
  total: string;
  recurring: string;
  lines: Array<{
    productId: string;
    cycle: BillingCycle;
    qty: number;
    setupFee: string;
    unitPrice: string;
    optionsTotal: string;
    lineSubtotal: string;
    discount: string;
    tax: string;
    total: string;
  }>;
};

function couponApplies(
  coupon: CouponInput,
  cycle: BillingCycle,
  productId: string,
  amount: ReturnType<typeof money>,
): boolean {
  if (coupon.minAmount && amount.lessThan(money(coupon.minAmount))) return false;
  if (coupon.cycles && coupon.cycles.length > 0 && !coupon.cycles.includes(cycle)) {
    return false;
  }
  if (coupon.productIds && coupon.productIds.length > 0 && !coupon.productIds.includes(productId)) {
    return false;
  }
  return true;
}

export function quoteOrder(input: QuoteInput): QuoteResult {
  const isFirst = input.isFirstPeriod !== false;
  const taxRate = input.taxExempt ? D(0) : D(input.taxRate ?? 0);
  let setupSum = money(0);
  let recurringSum = money(0);

  const rawLines = input.lines.map((line) => {
    const qty = Math.max(1, line.qty || 1);
    const optionPrice = line.options.reduce(
      (s, o) => add(s, mul(o.price, Math.max(1, o.qty || 1))),
      money(0),
    );
    const optionSetup = isFirst
      ? line.options.reduce(
          (s, o) => add(s, mul(o.setupFee, Math.max(1, o.qty || 1))),
          money(0),
        )
      : money(0);
    const setup = isFirst ? add(mul(line.setupFee, qty), optionSetup) : money(0);
    const unit = add(line.price, optionPrice);
    const recurring = mul(unit, qty);
    setupSum = add(setupSum, setup);
    recurringSum = add(recurringSum, recurring);
    return { line, qty, setup, unit, recurring, optionPrice };
  });

  const subtotalBeforeDiscount = add(setupSum, recurringSum);

  const lineResults = rawLines.map(({ line, qty, setup, unit, recurring, optionPrice }) => {
    let discount = money(0);
    if (input.coupon && couponApplies(input.coupon, line.cycle, line.productId, recurring)) {
      if (input.coupon.type === 'PERCENT') {
        discount = money(mul(recurring, D(input.coupon.value).div(100)));
      }
    }
    const lineSubtotal = add(setup, recurring);
    const taxableBase = line.taxable ? sub(add(setup, recurring), discount) : money(0);
    const tax = money(mul(clampNonNegative(taxableBase), taxRate.div(100)));
    return {
      productId: line.productId,
      cycle: line.cycle,
      qty,
      setupFee: toDb(setup),
      unitPrice: toDb(unit),
      optionsTotal: toDb(optionPrice),
      lineSubtotal: toDb(lineSubtotal),
      discount: toDb(discount),
      tax: toDb(tax),
      total: toDb(add(sub(lineSubtotal, discount), tax)),
      _recurring: recurring,
    };
  });

  let percentDiscount = lineResults.reduce((s, l) => add(s, l.discount), money(0));
  let fixedDiscount = money(0);
  if (input.coupon?.type === 'FIXED') {
    const eligible = rawLines.some(({ line, recurring }) =>
      couponApplies(input.coupon!, line.cycle, line.productId, recurring),
    );
    if (eligible) {
      fixedDiscount = money(input.coupon.value);
      if (fixedDiscount.greaterThan(recurringSum)) {
        fixedDiscount = recurringSum;
      }
    }
  }

  const discount = add(percentDiscount, fixedDiscount);
  const tax = lineResults.reduce((s, l) => add(s, l.tax), money(0));
  const total = clampNonNegative(add(sub(subtotalBeforeDiscount, discount), tax));

  return {
    subtotal: toDb(subtotalBeforeDiscount),
    setupFee: toDb(setupSum),
    discount: toDb(discount),
    tax: toDb(tax),
    total: toDb(total),
    recurring: toDb(recurringSum),
    lines: lineResults.map(({ _recurring: _, ...rest }) => rest),
  };
}

export function prorateUpgrade(input: {
  now: Date;
  periodStart: Date;
  nextDueDate: Date;
  oldRecurring: string;
  newRecurring: string;
}): { ratio: string; credit: string; debit: string; due: string } {
  const totalMs = input.nextDueDate.getTime() - input.periodStart.getTime();
  const remainMs = Math.max(0, input.nextDueDate.getTime() - input.now.getTime());
  const ratio = totalMs <= 0 ? D(0) : D(remainMs).div(totalMs);
  const credit = money(mul(input.oldRecurring, ratio));
  const debit = money(mul(input.newRecurring, ratio));
  const due = money(sub(debit, credit));
  return {
    ratio: ratio.toFixed(8),
    credit: toDb(credit),
    debit: toDb(debit),
    due: toDb(due),
  };
}
