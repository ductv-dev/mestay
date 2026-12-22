import { describe, expect, it } from 'vitest';
import { bookingPhase, calendarRange, dailyOccupancy } from './calendar';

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

describe('dailyOccupancy', () => {
  const { dates } = calendarRange('2026-12-31', 3);
  const byRoom = new Map([
    ['101', [
      { kind: 'reservation' as const, checkIn: '2026-12-30', checkOut: '2026-12-31' },
      { kind: 'reservation' as const, checkIn: '2027-01-01', checkOut: '2027-01-02' },
      { kind: 'monthly' as const, checkIn: '2027-01-02', checkOut: '2027-02-02' },
    ]],
    ['102', [{ kind: 'monthly' as const, checkIn: '2026-12-02', checkOut: '2027-01-02' }]],
    ['103', [{ kind: 'block' as const, checkIn: '2026-12-30', checkOut: '2027-01-03' }]],
  ]);

  it('tính cả thuê ngày và tháng, bỏ đêm trả phòng và không tính lịch khóa là khách', () => {
    expect(dailyOccupancy(dates, ['101', '102', '103', '104'], byRoom)).toEqual([
      { date: '2026-12-31', occupied: 1, total: 4, rate: 0.25 },
      { date: '2027-01-01', occupied: 2, total: 4, rate: 0.5 },
      { date: '2027-01-02', occupied: 1, total: 4, rate: 0.25 },
    ]);
  });

  it('chỉ đếm phòng đang hiển thị, kể cả khi khách cũ trả và khách mới đến cùng ngày', () => {
    expect(dailyOccupancy(dates, ['101'], byRoom).map((day) => day.rate)).toEqual([0, 1, 1]);
    expect(dailyOccupancy(dates, [], byRoom).map((day) => day.rate)).toEqual([0, 0, 0]);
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
