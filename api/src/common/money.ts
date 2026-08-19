import Decimal from 'decimal.js';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export const MONEY_DP = 4;
export const DISPLAY_DP = 2;

export type MoneyInput = Decimal.Value;

export function D(value: MoneyInput = 0): Decimal {
  if (value instanceof Decimal) return value;
  if (value === null || value === undefined || value === '') {
    return new Decimal(0);
  }
  return new Decimal(value);
}

export function money(value: MoneyInput): Decimal {
  return D(value).toDecimalPlaces(MONEY_DP);
}

export function add(...values: MoneyInput[]): Decimal {
  return money(values.reduce((acc: Decimal, v) => acc.plus(D(v)), new Decimal(0)));
}

export function sub(a: MoneyInput, b: MoneyInput): Decimal {
  return money(D(a).minus(D(b)));
}

export function mul(a: MoneyInput, b: MoneyInput): Decimal {
  return money(D(a).times(D(b)));
}

export function div(a: MoneyInput, b: MoneyInput): Decimal {
  const denom = D(b);
  if (denom.isZero()) {
    throw new Error('DIVISION_BY_ZERO');
  }
  return money(D(a).div(denom));
}

export function max(a: MoneyInput, b: MoneyInput): Decimal {
  const x = money(a);
  const y = money(b);
  return x.greaterThan(y) ? x : y;
}

export function min(a: MoneyInput, b: MoneyInput): Decimal {
  const x = money(a);
  const y = money(b);
  return x.lessThan(y) ? x : y;
}

export function clampNonNegative(value: MoneyInput): Decimal {
  return max(value, 0);
}

export function isPositive(value: MoneyInput): boolean {
  return money(value).greaterThan(0);
}

export function cmp(a: MoneyInput, b: MoneyInput): number {
  return money(a).comparedTo(money(b));
}

export function eq(a: MoneyInput, b: MoneyInput): boolean {
  return money(a).equals(money(b));
}

export function toStr(value: MoneyInput, dp = DISPLAY_DP): string {
  return D(value).toFixed(dp);
}

export function toDb(value: MoneyInput): string {
  return money(value).toFixed(MONEY_DP);
}

export function assertNoFloat(n: unknown): void {
  if (typeof n === 'number' && !Number.isInteger(n)) {
    throw new Error('FLOAT_MONEY_FORBIDDEN');
  }
}
