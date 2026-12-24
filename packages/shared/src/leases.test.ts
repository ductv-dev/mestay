import { describe, expect, it } from 'vitest';
import {
  addLeaseMonths, checkoutMove, lastBillingDay, leaseBill, leaseFeeAmount, leaseSchedule, nextLeaseBill, periodPrices, waterModeOf, withWaterMode,
} from './leases';
import { bookingInputSchema, leaseChangeSchema, leaseDefaultsSchema, leaseInputSchema, propertyUpdateSchema, roomInputSchema } from './schemas';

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
      usage: 20, electricity: 70_000, waterUsage: 0, water: 20_000, fees: [], feesTotal: 0, total: 610_000, error: null,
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

  it('tính khoản phí khác theo phòng, theo người, theo số lượng và chia theo ngày như phí dịch vụ', () => {
    const otherFees = [
      { name: 'Internet', amount: 100_000, per: 'room' as const, quantity: 1 },
      { name: 'Rác', amount: 20_000, per: 'person' as const, quantity: 1 },
      { name: 'Gửi xe', amount: 150_000, per: 'unit' as const, quantity: 2 },
    ];
    expect(otherFees.map((fee) => leaseFeeAmount(fee, 3))).toEqual([100_000, 60_000, 300_000]);
    const monthly = { ...prices, otherFees };
    const bill = leaseBill(monthly, 3, 100, 100);
    expect(bill.feesTotal).toBe(460_000);
    expect(bill.total).toBe(3_100_000 + 62_000 * 3 + 155_000 + 460_000 - 31_000);
    // Kỳ lẻ 5/31 ngày: chia đơn giá từng khoản rồi mới nhân số người, số lượng.
    const [partial] = leaseSchedule('2026-03-01', '2026-03-06');
    expect(periodPrices(monthly, partial!).otherFees!.map((fee) => fee.amount)).toEqual([16_129, 3_226, 24_194]);
    // Trả phòng sớm: khoản phí khác theo lựa chọn của phí dịch vụ.
    const shortened = { ...leaseSchedule('2026-03-01', '2026-04-01')[0]!, end: '2026-03-11' };
    expect(periodPrices(monthly, { ...shortened, fees: { water: 'daily', service: 'full' } }).otherFees![2]!.amount).toBe(150_000);
    expect(periodPrices(monthly, { ...shortened, fees: { water: 'full', service: 'daily' } }).otherFees![2]!.amount).toBe(50_000);
    // Hóa đơn nhận phòng không thu khoản phí nào.
    expect(leaseBill(periodPrices(monthly, { ...partial!, opening: true }), 3, 100, 100).feesTotal).toBe(0);
  });

  it('tính nước theo đồng hồ như điện, không chia đơn giá m³ theo ngày', () => {
    const metered = { ...prices, waterPerPerson: false, waterMetered: true, waterRate: 15_000 };
    const [partial] = leaseSchedule('2026-03-01', '2026-03-06');
    expect(periodPrices(metered, partial!).waterRate).toBe(15_000);
    expect(periodPrices(metered, { ...partial!, opening: true }).waterRate).toBe(0);
    const bill = leaseBill(metered, 2, 100, 120, { startWater: 40, endWater: 46 });
    expect(bill).toMatchObject({ waterUsage: 6, water: 90_000, error: null });
    expect(bill.total).toBe(3_100_000 + 70_000 + 90_000 + 155_000 - 31_000);
    expect(leaseBill(metered, 2, 100, 120, { startWater: 40, endWater: 39 }).error).toContain('nước');
    // Tạm tính khi chưa có chỉ số: chưa tính tiền nước.
    expect(leaseBill(metered, 2, 0, 0).water).toBe(0);
    expect(waterModeOf(metered)).toBe('meter');
    expect(waterModeOf(prices)).toBe('person');
    expect(withWaterMode(prices, 'room')).toMatchObject({ waterMetered: false, waterPerPerson: false });
    expect(withWaterMode(prices, 'meter')).toMatchObject({ waterMetered: true, waterPerPerson: false });
  });

  it('tính lại kỳ sau khi đổi số nước cuối kỳ, kể cả khi số điện giữ nguyên', () => {
    const metered = { ...prices, waterPerPerson: false, waterMetered: true, waterRate: 15_000 };
    const next = { prices: metered, people: 2, startMeter: 100, endMeter: 120, startWater: 40, endWater: 46 };
    expect(nextLeaseBill(next, 100, 40)).toBeNull();
    expect(nextLeaseBill(next, 100, 42)).toMatchObject({ waterUsage: 4, startWater: 42, error: null });
    expect(nextLeaseBill(next, 100, 47)?.error).toContain('46 m³');
    // Kỳ sau không tính theo đồng hồ: chỉ số nước không ảnh hưởng.
    expect(nextLeaseBill({ ...next, prices, startWater: null, endWater: null }, 100, 42)).toBeNull();
  });

  it('kiểm tra khoản phí khác, cách tính nước và đơn giá mặc định của tòa', () => {
    const bill = { action: 'bill', version: 1, start: input.checkIn, endMeter: 120, people: 2, prices };
    const fee = { name: ' Gửi xe ', amount: 100_000, per: 'room', quantity: 3 };
    expect(leaseChangeSchema.parse({ ...bill, prices: { ...prices, otherFees: [fee] } }))
      .toMatchObject({ prices: { otherFees: [{ name: 'Gửi xe', quantity: 1 }] } });
    expect(leaseChangeSchema.safeParse({ ...bill, prices: { ...prices, otherFees: [{ ...fee, name: '' }] } }).success).toBe(false);
    expect(leaseChangeSchema.safeParse({ ...bill, prices: { ...prices, otherFees: [{ ...fee, per: 'unit', quantity: 0 }] } }).success).toBe(false);
    expect(leaseChangeSchema.safeParse({ ...bill, prices: { ...prices, otherFees: Array(11).fill(fee) } }).success).toBe(false);
    expect(leaseChangeSchema.safeParse({ ...bill, prices: { ...prices, waterMetered: true } }).success).toBe(false);
    expect(leaseChangeSchema.safeParse({ ...bill, endWater: -1 }).success).toBe(false);
    expect(leaseInputSchema.safeParse({ ...input, initialWater: 12 }).success).toBe(true);
    const defaults = {
      electricityRate: 3_500, waterRate: 15_000, waterPerPerson: false, waterMetered: true, serviceFee: 0, otherFees: [fee],
    };
    expect(leaseDefaultsSchema.safeParse(defaults).success).toBe(true);
    expect(leaseDefaultsSchema.safeParse({ ...defaults, rent: 1 }).success).toBe(false);
    expect(propertyUpdateSchema.parse({ leaseDefaults: null })).toEqual({ leaseDefaults: null });
  });
});

describe('dời ngày trả', () => {
  const lease = { checkIn: '2026-01-10', checkOut: '2026-04-10', advanceFrom: '2026-01-10' };
  // Thu trước: hóa đơn nhận phòng thu tiền kỳ đầu, mỗi kỳ thu tiền phòng kỳ sau, kỳ cuối quyết toán.
  const base = { total: null, paidAt: null, installments: [], credit: 0 };
  const periods = () => [
    { ...base, opening: true, start: '2026-01-10', end: '2026-02-10', fullEnd: '2026-02-10', rentStart: '2026-01-10', total: 1, paidAt: 'x' },
    { ...base, start: '2026-01-10', end: '2026-02-10', fullEnd: '2026-02-10', rentStart: '2026-02-10', total: 1, paidAt: 'x' },
    { ...base, start: '2026-02-10', end: '2026-03-10', fullEnd: '2026-03-10', rentStart: '2026-03-10', total: 1 },
    { ...base, start: '2026-03-10', end: '2026-04-10', fullEnd: '2026-04-10', rentStart: null },
  ];

  it('rút ngắn giữ kỳ đã thu, hủy hóa đơn chưa thu bị cắt hoặc mất tiền phòng kỳ sau', () => {
    expect(checkoutMove(periods(), lease, '2026-03-20', false)).toEqual({ error: null, voided: 0, lastEnd: '2026-03-20', extended: false });
    // Ngày trả 10/03: kỳ 10/02 không cắt nhưng bỏ tiền phòng kỳ sau nên phải lập lại.
    expect(checkoutMove(periods(), lease, '2026-03-10', false)).toMatchObject({ error: null, voided: 1 });
    expect(checkoutMove(periods(), lease, '2026-02-20', false)).toMatchObject({ error: null, voided: 1 });
    expect(checkoutMove(periods(), lease, '2026-02-05', false)).toEqual({
      error: 'Ngày trả mới cắt vào kỳ đã thu tiền. Hãy hoàn tác đã thu của kỳ đó trước.', conflict: true,
    });
    expect(checkoutMove(periods(), lease, '2026-04-10', false)).toMatchObject({ error: 'Ngày trả mới trùng ngày trả hiện tại' });
    expect(checkoutMove(periods(), lease, '2026-01-10', true)).toMatchObject({ conflict: false });
  });

  it('nối dài kỳ đã trả sớm trong kỳ cuối, quá cuối kỳ thì chỉ Sửa hợp đồng được thêm kỳ', () => {
    const early = periods();
    Object.assign(early[3]!, { end: '2026-03-25' });
    const cut = { ...lease, checkOut: '2026-03-25' };
    expect(checkoutMove(early, cut, '2026-04-01', false)).toEqual({ error: null, voided: 0, lastEnd: '2026-04-01', extended: false });
    expect(checkoutMove(early, cut, '2026-05-10', false)).toMatchObject({ conflict: false, error: expect.stringContaining('Gia hạn') });
    expect(checkoutMove(early, cut, '2026-05-10', true)).toEqual({ error: null, voided: 0, lastEnd: '2026-04-10', extended: true });
    Object.assign(early[3]!, { total: 1 });
    expect(checkoutMove(early, cut, '2026-04-01', false)).toMatchObject({ voided: 1 });
    Object.assign(early[3]!, { paidAt: 'x' });
    expect(checkoutMove(early, cut, '2026-04-01', false)).toMatchObject({ conflict: true });
    // Kỳ cuối đủ tháng: chỉ thêm kỳ, không cho trả phòng sớm kéo dài.
    expect(checkoutMove(periods(), lease, '2026-05-10', false)).toMatchObject({ conflict: false });
    expect(checkoutMove(periods(), lease, '2026-05-10', true)).toEqual({ error: null, voided: 0, lastEnd: '2026-04-10', extended: true });
  });
});
