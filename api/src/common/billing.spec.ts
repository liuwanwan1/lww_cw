import { D, add, div, eq, money, toDb } from './money';
import { quoteOrder, prorateUpgrade } from './pricing.engine';
import { decideExpiryAction, shouldGenerateRenewalInvoice } from './expiry.policy';
import { addCycle } from './billing-cycle';

describe('money', () => {
  it('never loses cents on repeated add', () => {
    let s = money(0);
    for (let i = 0; i < 100; i += 1) s = add(s, '0.1');
    expect(toDb(s)).toBe('10.0000');
    expect(eq(s, '10')).toBe(true);
  });

  it('rejects zero division', () => {
    expect(() => div(1, 0)).toThrow();
  });
});

describe('pricing engine', () => {
  it('quotes VPS with options, percent coupon and tax', () => {
    const q = quoteOrder({
      taxRate: '6',
      isFirstPeriod: true,
      coupon: { type: 'PERCENT', value: '10' },
      lines: [
        {
          productId: 'p1',
          productName: 'VPS-1',
          cycle: 'MONTHLY',
          qty: 1,
          setupFee: '10.00',
          price: '100.00',
          taxable: true,
          options: [
            {
              optionId: 'loc',
              valueId: 'hk',
              label: 'HK',
              qty: 1,
              setupFee: '0',
              price: '20.00',
            },
          ],
        },
      ],
    });
    // recurring 120, 10% off = 12 discount, setup 10, tax 6% of (10+120-12)=7.08, total 130-12+7.08=125.08
    expect(q.subtotal).toBe('130.0000');
    expect(q.discount).toBe('12.0000');
    expect(q.tax).toBe('7.0800');
    expect(q.total).toBe('125.0800');
    expect(q.recurring).toBe('120.0000');
  });

  it('caps fixed coupon to recurring amount', () => {
    const q = quoteOrder({
      coupon: { type: 'FIXED', value: '999' },
      lines: [
        {
          productId: 'p1',
          productName: 'x',
          cycle: 'MONTHLY',
          qty: 1,
          setupFee: '5',
          price: '10',
          taxable: false,
          options: [],
        },
      ],
    });
    expect(q.discount).toBe('10.0000');
    expect(q.total).toBe('5.0000');
  });

  it('prorates upgrade difference', () => {
    const now = new Date('2026-08-16T00:00:00Z');
    const start = new Date('2026-08-01T00:00:00Z');
    const due = new Date('2026-09-01T00:00:00Z');
    const r = prorateUpgrade({
      now,
      periodStart: start,
      nextDueDate: due,
      oldRecurring: '100',
      newRecurring: '200',
    });
    expect(Number(r.due)).toBeGreaterThan(0);
    expect(r.debit).not.toBe(r.credit);
  });
});

describe('expiry policy', () => {
  const now = new Date('2026-08-19T00:00:00Z');

  it('generates renewal invoice when nextInvoiceDate passed', () => {
    expect(
      shouldGenerateRenewalInvoice({
        now,
        nextInvoiceDate: new Date('2026-08-18T00:00:00Z'),
        status: 'ACTIVE',
        autoRenew: true,
        cycle: 'MONTHLY',
      }),
    ).toBe(true);
  });

  it('does not invoice onetime products', () => {
    expect(
      shouldGenerateRenewalInvoice({
        now,
        nextInvoiceDate: new Date('2026-08-01T00:00:00Z'),
        status: 'ACTIVE',
        autoRenew: true,
        cycle: 'ONETIME',
      }),
    ).toBe(false);
  });

  it('suspends then terminates by overdue days', () => {
    expect(
      decideExpiryAction({
        now,
        nextDueDate: new Date('2026-08-16T00:00:00Z'),
        status: 'ACTIVE',
        suspendAfterDays: 3,
        terminateAfterDays: 14,
        autoSuspend: true,
        autoTerminate: true,
      }),
    ).toBe('suspend');

    expect(
      decideExpiryAction({
        now,
        nextDueDate: addCycle(new Date('2026-07-01T00:00:00Z'), 'MONTHLY'),
        status: 'SUSPENDED',
        suspendAfterDays: 3,
        terminateAfterDays: 14,
        autoSuspend: true,
        autoTerminate: true,
      }),
    ).toBe('terminate');
  });
});
