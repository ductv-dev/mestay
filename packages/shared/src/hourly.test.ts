import { describe, expect, it } from 'vitest';
import { addMinutes, diffMinutes, isValidLocalDateTime, nowLocal } from './dates';
import { comboEnd, comboPrice, comboStartAllowed, durationText, nightsTouched } from './hourly';
import { roomAccepts } from './rooms';
import { bookingInputSchema, bookingUpdateSchema, hourlyComboSchema, hourlyCombosSchema, propertyInputSchema } from './schemas';

const threeHours = hourlyComboSchema.parse({ name: 'Combo 3 giờ', price: 250_000, minutes: 180, extraHourPrice: 50_000 });
const overnight = hourlyComboSchema.parse({
  name: 'Qua đêm', price: 450_000, endTime: '12:00', startFrom: '20:00', startTo: '02:00',
});

describe('giờ địa phương', () => {
  it('cộng, trừ phút qua nửa đêm và cuối tháng', () => {
    expect(addMinutes('2026-01-31T22:30', 150)).toBe('2026-02-01T01:00');
    expect(diffMinutes('2026-12-31T21:00', '2027-01-01T12:00')).toBe(900);
    expect(isValidLocalDateTime('2026-02-30T10:00')).toBe(false);
    expect(isValidLocalDateTime('2026-02-28T24:00')).toBe(false);
    expect(nowLocal('Asia/Ho_Chi_Minh', new Date('2026-12-24T17:30:00Z'))).toBe('2026-12-25T00:30');
  });
});

describe('combo thuê giờ', () => {
  it('tính giờ trả theo số giờ hoặc giờ trả cố định, cộng giờ thêm', () => {
    expect(comboEnd('2026-05-01T14:00', threeHours)).toBe('2026-05-01T17:00');
    expect(comboEnd('2026-05-01T22:00', threeHours, 2)).toBe('2026-05-02T03:00');
    expect(comboEnd('2026-05-01T21:00', overnight)).toBe('2026-05-02T12:00');
    expect(comboEnd('2026-05-02T01:00', overnight)).toBe('2026-05-02T12:00');
    expect(comboEnd('2026-05-01T12:00', overnight, 1)).toBe('2026-05-02T13:00');
    expect(comboPrice(threeHours, 2)).toBe(350_000);
    expect(comboPrice(overnight, 3)).toBe(450_000);
  });

  it('kiểm tra khung nhận, kể cả khung qua nửa đêm', () => {
    expect(comboStartAllowed(threeHours, '03:00')).toBe(true);
    expect(comboStartAllowed(overnight, '21:30')).toBe(true);
    expect(comboStartAllowed(overnight, '01:59')).toBe(true);
    expect(comboStartAllowed(overnight, '02:00')).toBe(true);
    expect(comboStartAllowed(overnight, '12:00')).toBe(false);
    expect(comboStartAllowed({ startFrom: '08:00', startTo: '18:00' }, '18:01')).toBe(false);
    expect(durationText(90)).toBe('1 giờ 30 phút');
    expect(durationText(45)).toBe('45 phút');
  });

  it('bắt buộc chọn đúng một kiểu và khung nhận đủ hai đầu', () => {
    expect(hourlyComboSchema.safeParse({ name: 'A', price: 1, minutes: 60, endTime: '12:00' }).success).toBe(false);
    expect(hourlyComboSchema.safeParse({ name: 'A', price: 1 }).success).toBe(false);
    expect(hourlyComboSchema.safeParse({ name: 'A', price: 1, minutes: 60, startFrom: '08:00' }).success).toBe(false);
    expect(hourlyComboSchema.safeParse({ name: 'A', price: 1, minutes: 60, startFrom: '08:00', startTo: '08:00' }).success).toBe(false);
    expect(hourlyComboSchema.safeParse({ name: 'A', price: 1, minutes: 10 }).success).toBe(false);
    expect(hourlyCombosSchema.safeParse([threeHours, { ...threeHours, name: 'combo 3 GIỜ' }]).success).toBe(false);
    expect(threeHours).toEqual({
      name: 'Combo 3 giờ', price: 250_000, minutes: 180, endTime: null, startFrom: null, startTo: null, extraHourPrice: 50_000,
    });
  });
});

describe('đêm bị lượt giờ chạm vào', () => {
  it('combo buổi sáng chạm đêm trước, combo chiều chạm đêm đó, qua đêm chạm một đêm', () => {
    expect(nightsTouched('2026-05-02T09:00', '2026-05-02T12:30', '14:00', '12:00')).toEqual(['2026-05-01']);
    expect(nightsTouched('2026-05-02T12:30', '2026-05-02T13:30', '14:00', '12:00')).toEqual([]);
    expect(nightsTouched('2026-05-02T13:00', '2026-05-02T16:30', '14:00', '12:00')).toEqual(['2026-05-02']);
    expect(nightsTouched('2026-05-02T21:00', '2026-05-03T12:30', '14:00', '12:00')).toEqual(['2026-05-02']);
    expect(nightsTouched('2026-05-02T10:00', '2026-05-03T10:00', '14:00', '12:00')).toEqual(['2026-05-01', '2026-05-02']);
  });
});

describe('tòa bật thuê giờ', () => {
  it('thuê giờ phải đi kèm thuê ngày, mô hình theo giờ bật sẵn cả hai', () => {
    expect(propertyInputSchema.safeParse({ name: 'A', features: ['hourly'] }).success).toBe(false);
    expect(propertyInputSchema.safeParse({ name: 'A', features: ['monthly', 'hourly'] }).success).toBe(false);
    const created = propertyInputSchema.parse({ name: 'A', businessType: 'hourly_homestay' });
    expect(created.features).toEqual(['daily', 'hourly']);
    expect(created.turnoverMinutes).toBeUndefined();
    expect(roomAccepts(['daily', 'hourly'], 'daily', 'hourly')).toBe(true);
    expect(roomAccepts(['daily', 'monthly'], 'flexible', 'hourly')).toBe(false);
    expect(roomAccepts(['daily', 'monthly', 'hourly'], 'monthly', 'hourly')).toBe(false);
  });
});

describe('booking thuê giờ', () => {
  const base = {
    roomId: '677b4c8d-d97c-4a74-8162-9967cd1cef97', channelId: '677b4c8d-d97c-4a74-8162-9967cd1cef98',
    checkIn: '2026-05-01', checkOut: '2026-05-02', guestName: 'Khách', totalAmount: 250_000,
  };
  it('nhận giờ hợp lệ, tối thiểu 15 phút, tối đa 24 giờ', () => {
    const parsed = bookingInputSchema.parse({ ...base, hourly: { start: '2026-05-01T14:00', end: '2026-05-01T17:00', combo: ' ' } });
    expect(parsed.hourly).toEqual({ start: '2026-05-01T14:00', end: '2026-05-01T17:00', combo: null });
    for (const hourly of [
      { start: '2026-05-01T14:00', end: '2026-05-01T14:00' },
      { start: '2026-05-01T14:00', end: '2026-05-01T14:10' },
      { start: '2026-05-01T14:00', end: '2026-05-02T14:01' },
    ]) expect(bookingInputSchema.safeParse({ ...base, hourly }).success).toBe(false);
  });
  it('lượt giờ là đặt phòng nhập tổng tiền', () => {
    const hourly = { start: '2026-05-01T14:00', end: '2026-05-01T17:00' };
    expect(bookingInputSchema.safeParse({ ...base, hourly, kind: 'block' }).success).toBe(false);
    expect(bookingInputSchema.safeParse({ ...base, hourly, rateMode: 'per_night', nightlyRate: 1 }).success).toBe(false);
    expect(bookingUpdateSchema.safeParse({ version: 1, hourly }).success).toBe(true);
    expect(bookingUpdateSchema.safeParse({ version: 1, hourly, rateMode: 'per_night', nightlyRate: 1 }).success).toBe(false);
  });
});
