export type BillingCycle =
  | 'HOURLY'
  | 'MONTHLY'
  | 'QUARTERLY'
  | 'SEMIANNUALLY'
  | 'ANNUALLY'
  | 'BIENNIALLY'
  | 'TRIENNIALLY'
  | 'ONETIME';

export const CYCLE_MONTHS: Record<BillingCycle, number> = {
  HOURLY: 0,
  MONTHLY: 1,
  QUARTERLY: 3,
  SEMIANNUALLY: 6,
  ANNUALLY: 12,
  BIENNIALLY: 24,
  TRIENNIALLY: 36,
  ONETIME: 0,
};

export function addCycle(from: Date, cycle: BillingCycle, count = 1): Date {
  const d = new Date(from.getTime());
  if (cycle === 'HOURLY') {
    d.setHours(d.getHours() + count);
    return d;
  }
  if (cycle === 'ONETIME') {
    d.setFullYear(d.getFullYear() + 100 * count);
    return d;
  }
  d.setMonth(d.getMonth() + CYCLE_MONTHS[cycle] * count);
  return d;
}

export function daysBetween(a: Date, b: Date): number {
  return Math.floor((b.getTime() - a.getTime()) / 86_400_000);
}

export function addDays(from: Date, days: number): Date {
  const d = new Date(from.getTime());
  d.setDate(d.getDate() + days);
  return d;
}

export function startOfDay(d: Date): Date {
  const x = new Date(d.getTime());
  x.setHours(0, 0, 0, 0);
  return x;
}
