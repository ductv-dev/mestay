import type { LeasePeriod } from '@mestay/shared';
import { describe, expect, it } from 'vitest';
import { checkedOutEarly, checkoutChoices, checkoutPlan, type CheckoutLease } from './lease-checkout';

const period = (start: string, end: string, extra: Partial<LeasePeriod> = {}) => ({
  start, end, fullEnd: end, total: null, paidAt: null, installments: [], credit: 0,
  rentPeriod: null, opening: false, ...extra,
}) as LeasePeriod;

function lease(): CheckoutLease {
  return {
    checkIn: '2026-01-10', checkOut: '2026-04-10', advanceFrom: '2026-01-10',
    periods: [
      period('2026-01-10', '2026-02-10', { opening: true, total: 1, paidAt: 'x', rentPeriod: { start: '2026-01-10', end: '2026-02-10', fullEnd: '2026-02-10' } }),
      period('2026-01-10', '2026-02-10', { total: 1, paidAt: 'x', rentPeriod: { start: '2026-02-10', end: '2026-03-10', fullEnd: '2026-03-10' } }),
      period('2026-02-10', '2026-03-10', { total: 1, rentPeriod: { start: '2026-03-10', end: '2026-04-10', fullEnd: '2026-04-10' } }),
      period('2026-03-10', '2026-04-10'),
    ],
  };
}

describe('dời ngày trả trên web', () => {
  it('chỉ cho chọn kỳ chưa thu, đọc tiền phòng thu trước từ khoảng thuê', () => {
    const current = lease();
    expect(checkedOutEarly(current)).toBe(false);
    expect(checkoutChoices(current).map(({ period: item, latest }) => [item.start, latest])).toEqual([
      ['2026-02-10', '2026-03-10'], ['2026-03-10', '2026-04-10'],
    ]);
    // Trả ngày 10/03 bỏ tiền phòng kỳ sau trên hóa đơn kỳ 10/02 nên hủy hóa đơn đó.
    expect(checkoutPlan(current, '2026-03-10', false)).toMatchObject({ error: null, voided: 1 });
    expect(checkoutPlan(current, '2026-02-01', false)).toMatchObject({ conflict: true });
  });

  it('đã trả sớm thì cho dời muộn hơn tới cuối kỳ, đã thu hóa đơn trả phòng thì không chọn được', () => {
    const current = { ...lease(), checkOut: '2026-03-25' };
    Object.assign(current.periods[3]!, { end: '2026-03-25', fullEnd: '2026-04-10', total: 1 });
    // Hợp đồng ký kết thúc giữa kỳ: chỉ cho trả sớm hơn.
    expect(checkedOutEarly(current)).toBe(false);
    expect(checkoutChoices(current).at(-1)?.latest).toBe('2026-03-25');
    Object.assign(current.periods[3]!, { fees: { water: 'daily', service: 'daily' } });
    expect(checkedOutEarly(current)).toBe(true);
    expect(checkoutChoices(current).at(-1)?.latest).toBe('2026-04-10');
    expect(checkoutPlan(current, '2026-04-05', false)).toMatchObject({ error: null, voided: 1, lastEnd: '2026-04-05' });
    Object.assign(current.periods[3]!, { paidAt: 'x' });
    expect(checkoutChoices(current)).toEqual([]);
  });
});
