import { describe, expect, it } from 'vitest';
import { bookingPhase, calendarRange, dailyOccupancy, leaseNotice } from './calendar';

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

  it('tính cả thuê ngày và tháng, bỏ đêm trả phòng; lịch khóa không là khách cũng không còn trống', () => {
    expect(dailyOccupancy(dates, ['101', '102', '103', '104'], byRoom)).toEqual([
      { date: '2026-12-31', occupied: 1, free: 2, total: 4, rate: 0.25 },
      { date: '2027-01-01', occupied: 2, free: 1, total: 4, rate: 0.5 },
      { date: '2027-01-02', occupied: 1, free: 2, total: 4, rate: 0.25 },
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

describe('leaseNotice', () => {
  const today = '2026-12-30';
  const lease = { kind: 'monthly', checkIn: '2026-11-01', checkOut: '2027-02-01', leaseReminder: null } as const;

  it('nhắc trước 7 ngày tính theo ngày cuối tính tiền, không tính ngày trả phòng', () => {
    const ending = (checkOut: string) => leaseNotice({ ...lease, checkOut }, today);
    expect(ending('2027-01-08')).toBeNull();
    expect(ending('2027-01-07')).toMatchObject({ tone: 'expiring', text: 'Hết hạn 06/01' });
    expect(ending('2026-12-31')?.text).toBe('Hết hạn hôm nay');
    expect(ending(today)).toBeNull();
  });

  it.each([
    ['2027-01-03', undefined],
    ['2027-01-02', 'due'],
    ['2026-12-30', 'due'],
    ['2026-12-29', 'late'],
    ['2026-12-24', 'late'],
    ['2026-12-23', 'overdue'],
  ])('đổi màu đúng mốc kỳ thu %s', (date, tone) => {
    expect(leaseNotice({ ...lease, leaseReminder: { date, stage: 'payment' } }, today)?.tone).toBe(tone);
  });

  it('phân biệt chốt kỳ, chờ xác nhận và khách chậm trả', () => {
    const notice = (stage: 'billing' | 'confirmation' | 'payment') =>
      leaseNotice({ ...lease, leaseReminder: { date: '2026-12-29', stage } }, today);
    expect(notice('billing')?.text).toBe('Trễ chốt kỳ 1 ngày');
    expect(notice('confirmation')?.text).toBe('Chờ xác nhận · Trễ 1 ngày');
    expect(notice('payment')?.text).toBe('Chậm trả 1 ngày');
  });

  it('ghi cả hai mốc và ưu tiên khoản đến hạn hoặc đã trễ', () => {
    const ending = { ...lease, checkOut: '2027-01-02' };
    expect(leaseNotice({ ...ending, leaseReminder: { date: '2027-01-01', stage: 'billing' } }, today))
      .toMatchObject({ tone: 'expiring', text: 'Chốt kỳ · Hết hạn 01/01' });
    expect(leaseNotice({ ...ending, leaseReminder: { date: today, stage: 'payment' } }, today))
      .toMatchObject({ tone: 'due', text: 'Thu tiền hôm nay · Hết hạn 01/01' });
    expect(leaseNotice({ ...ending, leaseReminder: { date: '2026-12-20', stage: 'payment' } }, today))
      .toMatchObject({ tone: 'overdue', text: 'Chậm trả 10 ngày · Hết hạn 01/01' });
  });

  it('chỉ nhắc thuê tháng, vẫn báo tiền trễ vào ngày trả và giữ màu cũ cho lịch sử', () => {
    const late = { ...lease, leaseReminder: { date: '2026-12-25', stage: 'payment' } } as const;
    expect(leaseNotice({ ...late, kind: 'reservation' }, today)).toBeNull();
    expect(leaseNotice({ ...late, kind: 'block' }, today)).toBeNull();
    expect(leaseNotice({ ...late, checkOut: today }, today)?.tone).toBe('late');
    expect(leaseNotice({ ...late, checkOut: '2026-12-29' }, today)).toBeNull();
    expect(leaseNotice(lease, today)).toBeNull();
  });
});

describe('lượt thuê giờ trên lịch ngày', () => {
  const hourly = (start: string, end: string) => ({
    kind: 'reservation' as const, checkIn: start.slice(0, 10), checkOut: '2027-01-11',
    hourly: { start, end, combo: null },
  });
  it('không tính vào kín phòng theo đêm', () => {
    const byRoom = new Map([['r1', [hourly('2027-01-10T14:00', '2027-01-10T17:00')]]]);
    expect(dailyOccupancy(['2027-01-10'], ['r1'], byRoom)[0]).toMatchObject({ occupied: 0, free: 1 });
  });
  it('đã qua khi ngày trả phòng thực đã qua, kể cả lượt qua đêm', () => {
    expect(bookingPhase(hourly('2027-01-10T14:00', '2027-01-10T17:00'), '2027-01-11')).toBe('past');
    expect(bookingPhase(hourly('2027-01-10T21:00', '2027-01-11T12:00'), '2027-01-11')).toBe('current');
    expect(bookingPhase(hourly('2027-01-10T21:00', '2027-01-11T12:00'), '2027-01-09')).toBe('upcoming');
  });
});
