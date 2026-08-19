import type { BillingCycle } from './billing-cycle';
import { addCycle, daysBetween } from './billing-cycle';

export type ServiceLifecycleStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'TERMINATED' | 'CANCELLED' | 'FRAUD';

export type ExpiryDecision = 'none' | 'invoice' | 'remind' | 'suspend' | 'terminate';

export function shouldGenerateRenewalInvoice(input: {
  now: Date;
  nextInvoiceDate: Date;
  status: ServiceLifecycleStatus;
  autoRenew: boolean;
  cycle: BillingCycle;
}): boolean {
  if (!input.autoRenew) return false;
  if (input.status !== 'ACTIVE' && input.status !== 'SUSPENDED') return false;
  if (input.cycle === 'ONETIME') return false;
  return input.nextInvoiceDate.getTime() <= input.now.getTime();
}

export function decideExpiryAction(input: {
  now: Date;
  nextDueDate: Date;
  status: ServiceLifecycleStatus;
  suspendAfterDays: number;
  terminateAfterDays: number;
  autoSuspend: boolean;
  autoTerminate: boolean;
}): ExpiryDecision {
  if (input.status === 'TERMINATED' || input.status === 'CANCELLED' || input.status === 'FRAUD') {
    return 'none';
  }
  const overdue = daysBetween(input.nextDueDate, input.now);
  if (overdue < 0) return 'none';
  if (input.autoTerminate && overdue >= input.terminateAfterDays) return 'terminate';
  if (input.autoSuspend && input.status === 'ACTIVE' && overdue >= input.suspendAfterDays) {
    return 'suspend';
  }
  if (overdue >= 0 && input.status === 'ACTIVE') return 'remind';
  return 'none';
}

export function nextInvoiceDateFromDue(due: Date, daysBefore: number): Date {
  const d = new Date(due.getTime());
  d.setDate(d.getDate() - daysBefore);
  return d;
}

export function advanceServiceDates(due: Date, cycle: BillingCycle, daysBefore: number) {
  const nextDue = addCycle(due, cycle, 1);
  return {
    nextDueDate: nextDue,
    nextInvoiceDate: nextInvoiceDateFromDue(nextDue, daysBefore),
  };
}
