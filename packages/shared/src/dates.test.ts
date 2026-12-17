import { describe, expect, it } from 'vitest';
import { addDays, diffDays, eachDay, endOfMonth, isValidIsoDate, rangesOverlap, todayIso } from './dates';

describe('dates', () => {
  it('cộng ngày qua tháng và năm', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });

  it('đếm số đêm', () => {
    expect(diffDays('2026-12-24', '2026-12-27')).toBe(3);
  });

  it('liệt kê ngày', () => {
    expect(eachDay('2026-01-30', '2026-02-02')).toEqual([
      '2026-01-30',
      '2026-01-31',
      '2026-02-01',
      '2026-02-02',
    ]);
  });

  it('kiểm tra ngày hợp lệ', () => {
    expect(isValidIsoDate('2026-02-29')).toBe(false);
    expect(isValidIsoDate('2028-02-29')).toBe(true);
    expect(isValidIsoDate('2026-1-01')).toBe(false);
  });

  it('cuối tháng', () => {
    expect(endOfMonth('2026-02-10')).toBe('2026-02-28');
  });

  it('check-out trùng ngày check-in của khách sau không tính là trùng', () => {
    expect(rangesOverlap('2026-01-01', '2026-01-03', '2026-01-03', '2026-01-05')).toBe(false);
    expect(rangesOverlap('2026-01-01', '2026-01-04', '2026-01-03', '2026-01-05')).toBe(true);
  });

  it('ngày hôm nay theo giờ Việt Nam', () => {
    // 2026-12-17 18:00 UTC = 2026-12-18 01:00 tại Việt Nam
    expect(todayIso('Asia/Ho_Chi_Minh', new Date('2026-12-17T18:00:00Z'))).toBe('2026-12-18');
  });
});
