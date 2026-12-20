import { describe, expect, it } from 'vitest';
import { addLeaseMonths, lastBillingDay, leaseBill, leaseSchedule, nextLeaseBill, periodPrices } from './leases';
import { bookingInputSchema, leaseChangeSchema, leaseInputSchema, roomInputSchema } from './schemas';

const prices = {
  rent: 3_100_000, electricityRate: 3_500, waterRate: 62_000, waterPerPerson: true,
  serviceFee: 155_000, discount: 31_000,
};
const input = {
  roomId: '34efd485-d4f5-485a-ad9e-602730563458',
  checkIn: '2026-01-31', checkOut: '2026-03-31', initialMeter: 100, prices,
  contact: { guestName: 'Mai', guestPhone: '0912345678', people: 2, occupants: [], whatsapp: '', notes: '' },
};

describe('Kỳ thuê tháng', () => {
  it('tính đến hết ngày trước kỳ sau mà không đổi ngày trả phòng', () => {
    expect(leaseSchedule('2026-08-09', '2026-10-09').map(({ start, end }) => [start, lastBillingDay(end)]))
      .toEqual([['2026-08-09', '2026-09-08'], ['2026-09-09', '2026-10-08']]);
    expect(lastBillingDay('2028-03-01')).toBe('2028-02-29');
    expect(lastBillingDay('2027-01-01')).toBe('2026-12-31');
  });

  it('giữ ngày gốc khi đi qua tháng ngắn và năm nhuận', () => {
    expect(addLeaseMonths('2027-12-31', 2)).toBe('2028-02-29');
    expect(addLeaseMonths('2028-02-29', 1, 31)).toBe('2028-03-31');
    expect(leaseSchedule(input.checkIn, input.checkOut).map((period) => period.end))
      .toEqual(['2026-02-28', '2026-03-31']);
    expect(leaseSchedule('2026-02-28', '2026-05-02', 31).map((period) => period.end))
      .toEqual(['2026-03-31', '2026-04-30', '2026-05-02']);
  });

  it('chia kỳ lẻ theo ngày, điện vẫn tính trên toàn bộ số kWh thực dùng', () => {
    const [period] = leaseSchedule('2026-03-01', '2026-03-06');
    const prorated = periodPrices(prices, period!);
    expect(prorated).toEqual({ ...prices, rent: 500_000, waterRate: 10_000, serviceFee: 25_000, discount: 5_000 });
    expect(leaseBill(prorated, 2, 100, 120)).toEqual({
      usage: 20, electricity: 70_000, water: 20_000, total: 610_000, error: null,
    });
    expect(leaseBill({ ...prorated, waterPerPerson: false }, 3, 100, 100).total).toBe(530_000);
    expect(prices.rent).toBe(3_100_000);
  });

  it('chỉ tính lại kỳ sau đã có số cuối khi thay đổi số đầu, kể cả kỳ lẻ dùng 0 kWh', () => {
    const partial = periodPrices(prices, leaseSchedule('2026-03-01', '2026-03-06')[0]!);
    const next = { prices: partial, people: 2, startMeter: 100, endMeter: 120 };
    expect(nextLeaseBill(next, 100)).toBeNull();
    expect(nextLeaseBill({ ...next, endMeter: null }, 115)).toBeNull();
    expect(nextLeaseBill(next, 120)).toMatchObject({ usage: 0, total: 540_000, error: null });
    expect(nextLeaseBill(next, 90)).toMatchObject({ usage: 30, total: 645_000, error: null });
    expect(nextLeaseBill(next, 121)?.error).toContain('120 kWh');
  });

  it('chặn chỉ số lùi, tiền âm và tổng vượt giới hạn lưu trữ', () => {
    expect(leaseBill(prices, 2, 120, 100).error).toBeTruthy();
    expect(leaseBill({ ...prices, discount: 5_000_000 }, 2, 100, 100).error).toBeTruthy();
    expect(leaseBill({ ...prices, electricityRate: 1_000_000 }, 2, 0, 999_999_999).error).toBeTruthy();
  });

  it('mặc định cho thuê linh động, chỉ tạo hợp đồng qua schema thuê tháng', () => {
    expect(roomInputSchema.parse({ name: '101', propertyId: input.roomId }).rentalMode).toBe('flexible');
    expect(bookingInputSchema.safeParse({ ...input, kind: 'monthly', channelId: input.roomId, guestName: 'Mai' }).success).toBe(false);
    expect(leaseInputSchema.safeParse({ ...input, checkOut: '2029-01-31' }).success).toBe(true);
    expect(leaseInputSchema.safeParse({ ...input, checkOut: input.checkIn }).success).toBe(false);
    expect(leaseInputSchema.safeParse({ ...input, initialMeter: -1 }).success).toBe(false);
    expect(leaseInputSchema.safeParse({ ...input, contact: { ...input.contact, people: 0 } }).success).toBe(false);
    const bill = { action: 'bill', version: 1, start: input.checkIn, endMeter: 120, people: 2, prices };
    expect(leaseChangeSchema.safeParse(bill).success).toBe(true);
    expect(leaseChangeSchema.safeParse({ ...bill, paid: true }).success).toBe(false);
    const payment = { action: 'payment', version: 2, start: input.checkIn };
    expect(leaseChangeSchema.safeParse(payment).success).toBe(false);
    expect(leaseChangeSchema.safeParse({ ...payment, method: 'invalid' }).success).toBe(false);
    const transfer = { method: 'transfer', amount: 125000, optionId: input.roomId };
    expect(leaseChangeSchema.parse({ ...payment, lines: [{ ...transfer, reference: ' TX123 ' }] }))
      .toEqual({ ...payment, lines: [{ ...transfer, reference: 'TX123' }] });
    expect(leaseChangeSchema.safeParse({ ...payment, lines: [{ method: 'transfer', amount: 125000 }] }).success).toBe(false);
    expect(leaseChangeSchema.safeParse({ ...payment, lines: [{ ...transfer, amount: 0 }] }).success).toBe(false);
    expect(leaseChangeSchema.safeParse({ ...bill, total: 0 }).success).toBe(false);
    expect(leaseChangeSchema.safeParse({ ...bill, prices: { ...prices, rent: 0.5 } }).success).toBe(false);
  });
});
