import { describe, expect, it } from 'vitest';
import { stayReminders } from './reminders';
import { bookingInputSchema, residentsSchema, type Resident } from './schemas';

const today = '2026-12-29';
const stay = {
  id: 'booking', roomName: 'P101', propertyName: 'Nhà A', guestName: 'Minh', kind: 'monthly',
  checkIn: '2026-12-06', checkOut: '2027-01-06',
};
const foreign = {
  type: 'foreign', name: 'Anna', registeredOn: '2026-12-10', registeredUntil: '2026-12-28',
  visaExpiry: '2027-01-05', visaNumber: 'TEST-VISA',
} satisfies Resident;
const local = { type: 'vietnamese', name: 'Minh', registeredOn: null, registeredUntil: today } satisfies Resident;

describe('Nhắc hạn theo người ở', () => {
  it('nhắc đúng 7 ngày, tính cả ngày cuối hợp đồng, giữ cảnh báo quá hạn và ẩn số visa', () => {
    const reminders = stayReminders(today, stay, [foreign, local]);
    expect(reminders.map(({ kind, date, name }) => [kind, date, name])).toEqual([
      ['lease', '2027-01-05', 'Minh'], ['visa', '2027-01-05', 'Anna'],
      ['registration', '2026-12-28', 'Anna'], ['temporaryResidence', today, 'Minh'],
    ]);
    expect(JSON.stringify(reminders)).not.toContain(foreign.visaNumber);
    expect(stayReminders('2026-12-28', stay, [foreign]).map((item) => item.kind)).toEqual(['registration']);
  });

  it('thuê ngày chỉ nhắc giấy tờ trong thời gian ở và dừng khi đã gia hạn', () => {
    const daily = { ...stay, kind: 'reservation', checkOut: '2027-01-05' };
    expect(stayReminders(today, daily, [foreign]).map((item) => item.kind)).toEqual(['registration']);
    expect(stayReminders(today, daily, [{ ...foreign, registeredUntil: '2027-01-20' }])).toEqual([]);
    expect(stayReminders(daily.checkOut, daily, [foreign])).toEqual([]);
    expect(stayReminders(today, { ...daily, checkIn: '2026-12-30' }, [local])).toEqual([]);
  });

  it('kiểm tra loại hồ sơ, ngày đăng ký và loại booking', () => {
    expect(residentsSchema.safeParse([foreign, local]).success).toBe(true);
    expect(residentsSchema.safeParse([{ ...local, visaNumber: 'abc' }]).success).toBe(false);
    expect(residentsSchema.safeParse([{ ...foreign, visaExpiry: '2027-02-29' }]).success).toBe(false);
    expect(residentsSchema.safeParse([{ ...local, registeredOn: '2026-12-30' }]).success).toBe(false);
    const block = { kind: 'block', roomId: '677b4c8d-d97c-4a74-8162-9967cd1cef97', checkIn: today, checkOut: stay.checkOut };
    expect(bookingInputSchema.safeParse(block).success).toBe(true);
    expect(bookingInputSchema.safeParse({ ...block, residents: [local] }).success).toBe(false);
  });
});
