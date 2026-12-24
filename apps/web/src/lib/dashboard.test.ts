import { describe, expect, it } from 'vitest';
import { change, compactVND, dailyRevenue, niceTicks, previousRange, quickRange, rangeLabel } from './dashboard';

describe('quickRange', () => {
  const today = '2026-12-24';

  it('tháng này và tháng trước là trọn tháng', () => {
    expect(quickRange('month', today)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(quickRange('lastMonth', today)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(quickRange('lastMonth', '2027-01-05')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });

  it('ngày qua không tính hôm nay, ngày tới bắt đầu từ hôm nay', () => {
    expect(quickRange('past7', today)).toEqual({ from: '2026-12-17', to: '2026-12-23' });
    expect(quickRange('past30', today)).toEqual({ from: '2026-11-24', to: '2026-12-23' });
    expect(quickRange('next30', today)).toEqual({ from: '2026-12-24', to: '2027-01-22' });
  });
});

describe('previousRange', () => {
  it('trọn tháng so với tháng liền trước, kể cả tháng ngắn hơn', () => {
    expect(previousRange({ from: '2027-03-01', to: '2027-03-31' })).toEqual({ from: '2027-02-01', to: '2027-02-28' });
    expect(previousRange({ from: '2027-01-01', to: '2027-01-31' })).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });

  it('khoảng khác so với cùng số ngày ngay trước', () => {
    expect(previousRange({ from: '2026-12-17', to: '2026-12-23' })).toEqual({ from: '2026-12-10', to: '2026-12-16' });
    expect(previousRange({ from: '2026-12-01', to: '2026-12-15' })).toEqual({ from: '2026-11-16', to: '2026-11-30' });
  });
});

describe('rangeLabel', () => {
  it('gọn theo tháng và năm', () => {
    expect(rangeLabel({ from: '2026-12-01', to: '2026-12-31' })).toBe('Tháng 12/2026');
    expect(rangeLabel({ from: '2026-12-17', to: '2026-12-23' })).toBe('17/12 – 23/12/2026');
    expect(rangeLabel({ from: '2026-12-28', to: '2027-01-03' })).toBe('28/12/2026 – 03/01/2027');
    expect(rangeLabel({ from: '2026-12-24', to: '2026-12-24' })).toBe('24/12/2026');
  });
});

describe('dailyRevenue', () => {
  it('điền 0 cho ngày không bán được đêm nào', () => {
    const days = dailyRevenue({ days: [{ date: '2026-12-02', revenue: 500_000, roomNights: 1 }] }, { from: '2026-12-01', to: '2026-12-03' });
    expect(days).toEqual([
      { date: '2026-12-01', revenue: 0, roomNights: 0 },
      { date: '2026-12-02', revenue: 500_000, roomNights: 1 },
      { date: '2026-12-03', revenue: 0, roomNights: 0 },
    ]);
  });
});

describe('change', () => {
  it('tính phần trăm thay đổi, bỏ qua khi kỳ trước bằng 0', () => {
    expect(change(150, 100)).toBe(0.5);
    expect(change(50, 100)).toBe(-0.5);
    expect(change(100, 0)).toBeNull();
  });
});

describe('compactVND', () => {
  it('rút gọn theo nghìn, triệu, tỷ', () => {
    expect(compactVND(0)).toBe('0');
    expect(compactVND(500_000)).toBe('500k');
    expect(compactVND(1_500_000)).toBe('1,5tr');
    expect(compactVND(12_000_000)).toBe('12tr');
    expect(compactVND(1_230_000_000)).toBe('1,2 tỷ');
  });
});

describe('niceTicks', () => {
  it('chia trục tròn số và phủ hết giá trị lớn nhất', () => {
    expect(niceTicks(0)).toEqual([0]);
    expect(niceTicks(9_000_000)).toEqual([0, 2_500_000, 5_000_000, 7_500_000, 10_000_000]);
    const ticks = niceTicks(3_100_000);
    expect(ticks[0]).toBe(0);
    expect(ticks.at(-1)!).toBeGreaterThanOrEqual(3_100_000);
    expect(ticks.length).toBeLessThanOrEqual(6);
  });
});
