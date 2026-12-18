import { describe, expect, it } from 'vitest';
import { bookingPhase, calendarRange } from './calendar';

describe('calendarRange', () => {
  it('bắt đầu đúng ngày chọn dù cần tải khách trả phòng từ đêm trước', () => {
    const { queryFrom, dates, to } = calendarRange('2027-01-01', 7);
    expect(queryFrom).toBe('2026-12-31');
    expect(dates[0]).toBe('2027-01-01');
    expect(dates).toHaveLength(7);
    expect(dates.at(-1)).toBe('2027-01-07');
    expect(to).toBe(dates.at(-1));
  });

  it('hiện đủ số ngày qua tháng có ngày nhuận', () => {
    const { dates } = calendarRange('2028-02-28', 31);
    expect(dates).toHaveLength(31);
    expect(dates[1]).toBe('2028-02-29');
    expect(dates.at(-1)).toBe('2028-03-29');
  });
});

describe('bookingPhase', () => {
  const stay = { kind: 'reservation', checkIn: '2026-12-18', checkOut: '2026-12-20' } as const;

  it.each([
    ['2026-12-17', 'upcoming'],
    ['2026-12-18', 'current'],
    ['2026-12-19', 'current'],
    ['2026-12-20', 'current'],
    ['2026-12-21', 'past'],
  ])('hiển thị booking vào ngày %s theo nhóm %s', (today, expected) => {
    expect(bookingPhase(stay, today)).toBe(expected);
  });

  it('vẫn phân biệt khóa phòng dù đã qua ngày kết thúc', () => {
    expect(bookingPhase({ ...stay, kind: 'block' }, '2026-12-21')).toBe('block');
  });
});
