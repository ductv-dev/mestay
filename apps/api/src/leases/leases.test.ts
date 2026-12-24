import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { EARLIER_RECEIPTS_ERROR, leaseChangeSchema, paymentHistory, type LeaseChange, type LeasePrices } from '@mestay/shared';
import { describe, expect, it, vi } from 'vitest';
import type { TenantUser } from '../common/request-user';
import { LeasesService } from './leases.service';

const user: TenantUser = {
  id: 'staff', fullName: 'Lễ tân', role: 'staff', tenantId: 'tenant', ip: null, userAgent: null,
};
const prices: LeasePrices = {
  rent: 3_000_000, electricityRate: 3500, waterRate: 50_000, waterPerPerson: true, serviceFee: 80_000, discount: 100_000,
  waterMetered: false, otherFees: [],
};
// Cột mới (migration 0022) luôn có trong bản ghi thật.
const water = { startWater: null, endWater: null, waterMetered: false, otherFees: [] };
const bill = {
  action: 'bill', version: 3, start: '2020-02-29', people: 2, prices, endMeter: 430,
} satisfies LeaseChange;

function setup() {
  const booking = { id: 'booking', propertyId: 'property', tenantId: user.tenantId, version: 3, residents: [],
    checkIn: '2020-01-31', checkOut: '2020-03-31', adults: 2 };
  const lease = { bookingId: booking.id, propertyId: booking.propertyId, tenantId: user.tenantId,
    initialMeter: 300, initialWater: 0, anchorDay: 31, ...prices };
  const periods = [
    { bookingId: booking.id, start: booking.checkIn, end: bill.start, fullEnd: bill.start, startMeter: 300, endMeter: 400, total: 3_430_000, paidAt: null, credit: 0, collection: null, ...water },
    { bookingId: booking.id, start: bill.start, end: booking.checkOut, fullEnd: booking.checkOut, startMeter: null, endMeter: null, total: null, paidAt: null, credit: 0, collection: null, ...water },
  ];
  const tx = {
    select: vi.fn().mockReturnThis(), from: vi.fn().mockReturnThis(), innerJoin: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(), orderBy: vi.fn().mockResolvedValue(periods),
    for: vi.fn().mockResolvedValue([{ booking, lease, active: true, propertyActive: true }]),
    update: vi.fn().mockReturnThis(), set: vi.fn().mockReturnThis(), returning: vi.fn().mockResolvedValue([booking]),
    insert: vi.fn().mockReturnThis(), values: vi.fn(), delete: vi.fn().mockReturnThis(),
  };
  const db = { transaction: (run: (transaction: typeof tx) => Promise<unknown>) => run(tx) };
  const access = {
    propertyAccess: vi.fn().mockResolvedValue({ scope: ['property'], readOnly: new Set() }),
    propertyScope: vi.fn().mockResolvedValue(['property']), propertyCondition: vi.fn(), assertPropertyAccess: vi.fn(),
  };
  const audit = { log: vi.fn() };
  const bookings = { rebuildClosures: vi.fn() };
  const cleanup = { run: vi.fn() };
  const args = [db, access, audit, bookings, cleanup] as unknown as ConstructorParameters<typeof LeasesService>;
  return { service: new LeasesService(...args), access, audit, tx, periods, booking, lease, bookings, cleanup };
}

describe('Hợp đồng thuê tháng', () => {
  it('xếp từng giao dịch trong một lần tất toán theo giờ nhận, hoàn tác riêng khoản cuối', async () => {
    const { service, tx, periods, audit } = setup();
    const period = periods[0]!;
    Object.assign(period, { confirmedAt: new Date(), total: 3_430_800 });
    const key = { version: 3, start: period.start };
    const earlier = '2020-02-29T16:59:00.000Z';
    const later = '2020-02-29T17:01:00.000Z';
    await service.change(user, 'booking', leaseChangeSchema.parse({
      ...key, action: 'payment', acceptShortfall: true, lines: [
        { method: 'card', amount: 430_000, paidAt: later, reference: 'GD2' },
        { method: 'cash', amount: 3_000_000, paidAt: earlier, reference: 'GD1' },
      ],
    }));
    const saved = tx.set.mock.calls[0]![0];
    expect(saved.paidAt).toEqual(new Date(later));
    expect(saved.collection).toMatchObject({ received: 3_430_000, waived: 800 });
    const history = paymentHistory({ ...saved, paidAt: saved.paidAt.toISOString(), total: period.total });
    expect(history).toMatchObject([
      { stage: 'partial', paidAt: earlier, collection: { received: 3_000_000, lines: [{ reference: 'GD1' }] } },
      { stage: 'final', paidAt: later, collection: { received: 430_000, lines: [{ reference: 'GD2' }] } },
    ]);
    expect(audit.log).toHaveBeenCalledTimes(1);
    Object.assign(period, saved);
    tx.set.mockClear();
    await service.change(user, 'booking', { ...key, action: 'undoPayment' });
    Object.assign(period, tx.set.mock.calls[0]![0]);
    expect(period).toMatchObject({ paidAt: null, collection: null, installments: [{ paidAt: earlier, received: 3_000_000 }] });
  });

  it('không cho các giao dịch trước lần tất toán đã đủ tiền, trả tiền dư từ giao dịch cuối', async () => {
    const { service, tx, periods } = setup();
    const period = periods[0]!;
    Object.assign(period, { confirmedAt: new Date(), total: 3_000_000 });
    const pay = (cashAt: string, cardAt: string) => service.change(user, 'booking', leaseChangeSchema.parse({
      version: 3, start: period.start, action: 'payment', surplus: 'return', lines: [
        { method: 'cash', amount: 3_000_000, paidAt: cashAt },
        { method: 'card', amount: 200_000, paidAt: cardAt },
      ],
    }));
    const first = '2020-02-29T16:59:00.000Z';
    const second = '2020-02-29T17:01:00.000Z';
    // Tiền mặt trước đã đủ hóa đơn, khoản thẻ sau chỉ là tiền thừa.
    await expect(pay(first, second)).rejects.toThrow(EARLIER_RECEIPTS_ERROR);
    expect(tx.set).not.toHaveBeenCalled();
    await pay(second, first);
    const saved = tx.set.mock.calls[0]![0];
    expect(saved.collection).toMatchObject({ received: 3_000_000, returned: 200_000 });
    expect(paymentHistory({ ...saved, paidAt: saved.paidAt.toISOString(), total: period.total })).toMatchObject([
      { stage: 'partial', paidAt: first, collection: { received: 200_000 } },
      { stage: 'final', paidAt: second, collection: { received: 2_800_000, returned: 200_000 } },
    ]);
  });

  it('xóa hóa đơn đã lập chưa thu về trạng thái chưa lập, giữ tiền trả trước và ghi nhật ký', async () => {
    const { service, tx, periods, audit } = setup();
    const period = periods[0]!;
    const advance = { paidAt: '2020-02-01T03:00:00.000Z', collectedBy: 'Lễ tân', advance: true, received: 500_000,
      lines: [{ method: 'cash', amount: 500_000 }] };
    Object.assign(period, prices, {
      people: 2, invoice: { number: 'MS-1-3', issuedOn: '2020-02-29' }, invoiceLanguage: 'vi',
      sentAt: new Date(), confirmedAt: new Date(), installments: [advance],
    });
    await service.change(user, 'booking', leaseChangeSchema.parse({ action: 'unbill', version: 3, start: period.start }));
    const saved = tx.set.mock.calls[0]![0];
    expect(saved).toEqual({
      startMeter: null, endMeter: null, startWater: null, endWater: null, total: null, depositUsed: 0, extras: null,
      invoice: null, invoiceLanguage: null, sentAt: null, confirmedAt: null,
    });
    expect(audit.log).toHaveBeenCalledWith(tx, user, expect.objectContaining({
      action: 'update', changes: expect.objectContaining({ total: expect.anything(), endMeter: expect.anything() }),
      snapshot: expect.objectContaining({ action: 'unbill' }),
    }));
  });

  it('không xóa hóa đơn nhận phòng, đã thu, đã thu một phần, chưa lập hoặc khi kỳ sau đã lập', async () => {
    const attempt = async (prepare: (periods: Record<string, unknown>[]) => void, start = '2020-01-31', opening?: boolean) => {
      const { service, tx, periods } = setup();
      prepare(periods as Record<string, unknown>[]);
      const result = service.change(user, 'booking', { action: 'unbill', version: 3, start, opening });
      await result.catch(() => undefined);
      expect(tx.set).not.toHaveBeenCalled();
      return result;
    };
    await expect(attempt((periods) => periods.unshift({ ...periods[0], opening: true, total: 3_000_000 }), '2020-01-31', true))
      .rejects.toThrow('Không xóa hóa đơn nhận phòng');
    await expect(attempt((periods) => Object.assign(periods[1]!, { total: 1_000_000, startMeter: 400, endMeter: 420 })))
      .rejects.toThrow('Chỉ xóa được hóa đơn kỳ gần nhất');
    await expect(attempt((periods) => Object.assign(periods[0]!, { paidAt: new Date() }))).rejects.toThrow('đã thu tiền');
    await expect(attempt((periods) => Object.assign(periods[0]!, { installments: [
      { paidAt: '2020-02-29T03:00:00.000Z', advance: false, received: 100_000, lines: [{ method: 'cash', amount: 100_000 }] },
    ] }))).rejects.toThrow('Hãy hoàn tác các lần thu');
    await expect(attempt(() => undefined, '2020-02-29')).rejects.toThrow('Cần lập hóa đơn trước');
  });

  it('giữ từng giao dịch thu một phần kể cả cùng phút, không lưu dở khi một mốc giờ sai', async () => {
    const { service, tx, periods } = setup();
    const period = periods[0]!;
    const paidAt = '2020-02-10T04:30:00.000Z';
    Object.assign(period, { ...prices, confirmedAt: new Date(), installments: [
      { paidAt, received: 100_000, advance: false, lines: [{ method: 'cash', amount: 100_000 }] },
    ] });
    const receive = (time: string) => service.change(user, 'booking', {
      action: 'installment', version: 3, start: period.start, paidAt,
      lines: [{ method: 'cash', amount: 250_000 }, { method: 'card', amount: 500_000, paidAt: time }],
    });
    await expect(receive('2099-01-01T00:00:00Z')).rejects.toThrow('Thời gian');
    await expect(receive('2020-02-10T04:29:00Z')).rejects.toThrow('Thời gian');
    expect(tx.set).not.toHaveBeenCalled();
    await receive(paidAt);
    expect(tx.set.mock.calls[0]![0].installments).toMatchObject([
      { received: 100_000 }, { paidAt, received: 250_000 }, { paidAt, received: 500_000 },
    ]);
  });

  it('ghi nhận từng giao dịch thu trước theo giờ riêng', async () => {
    const { service, tx, periods } = setup();
    const period = periods[1]!;
    Object.assign(period, prices, { end: '2099-03-31', rentStart: '2099-03-31', rentEnd: '2099-04-30', rentFullEnd: '2099-04-30' });
    const first = '2020-01-10T02:00:00.000Z';
    const second = '2020-01-12T06:30:00.000Z';
    await service.change(user, 'booking', {
      action: 'installment', version: 3, start: period.start,
      lines: [{ method: 'cash', amount: 200_000, paidAt: first }, { method: 'card', amount: 300_000, paidAt: second }],
    });
    expect(tx.set.mock.calls[0]![0].installments).toMatchObject([
      { advance: true, paidAt: first, received: 200_000 }, { advance: true, paidAt: second, received: 300_000 },
    ]);
  });

  it('thu trước tiền phòng tối đa sau giảm giá, không chốt điện hay đặt trạng thái đã thu', async () => {
    const { service, tx, periods } = setup();
    const period = periods[1]!;
    Object.assign(period, prices, { rentStart: '2099-03-31', rentEnd: '2099-04-30', rentFullEnd: '2099-04-30',
      end: '2099-03-31', credit: 100_000, installments: [] });
    const receive = (amount: number) => service.change(user, 'booking', {
      action: 'installment', version: 3, start: period.start, lines: [{ amount, method: 'cash' }],
    });
    await expect(receive(2_800_001)).rejects.toThrow('Vượt tiền phòng');
    await receive(2_800_000);
    expect(tx.set.mock.calls[0]![0]).toEqual({ installments: [{
      lines: [{ amount: 2_800_000, method: 'cash' }], received: 2_800_000,
      paidAt: expect.any(String), collectedBy: user.fullName, advance: true,
    }] });
    Object.assign(period, tx.set.mock.calls[0]![0]);
    await expect(receive(1)).rejects.toThrow('Vượt tiền phòng');
    await expect(service.change(user, 'booking', { action: 'shorten', version: 3, checkOut: '2020-03-12' }))
      .rejects.toBeInstanceOf(ConflictException);
  });

  it('lưu từng lần sau xác nhận, cộng đúng lần cuối và hoàn tác từng bước', async () => {
    const { service, tx, periods, audit } = setup();
    const period = periods[0]!;
    const key = { version: 3, start: period.start };
    const partial = { action: 'installment', ...key, paidAt: '2020-01-31T01:15:00.000Z',
      lines: [{ method: 'cash', amount: 1_000_000 }] } satisfies LeaseChange;
    const apply = async (body: LeaseChange) => {
      tx.set.mockClear();
      await service.change(user, 'booking', body);
      Object.assign(period, tx.set.mock.calls[0]![0]);
    };
    await expect(apply(partial)).rejects.toThrow('xác nhận');
    Object.assign(period, { ...prices, confirmedAt: new Date(), installments: [] });
    await apply(partial);
    expect(period).toMatchObject({ paidAt: null, collection: null, installments: [{
      paidAt: partial.paidAt, collectedBy: user.fullName, received: 1_000_000, advance: false,
    }] });
    await expect(apply({ ...partial, paidAt: '2099-01-01T00:00:00.000Z' })).rejects.toThrow('Thời gian');
    await expect(apply({ ...partial, paidAt: '2020-01-30T23:00:00.000Z' })).rejects.toThrow('Thời gian');
    await expect(apply({ ...bill, ...key })).rejects.toBeInstanceOf(ConflictException);
    await apply({ action: 'payment', ...key, lines: [{ method: 'card', amount: 2_430_000 }] });
    expect(period).toMatchObject({ paidAt: expect.any(Date), collection: { received: 3_430_000,
      lines: [...partial.lines, { method: 'card', amount: 2_430_000 }] } });
    await apply({ action: 'undoPayment', ...key });
    expect(period).toMatchObject({ paidAt: null, collection: null, installments: [{ received: 1_000_000 }] });
    await apply({ action: 'undoPayment', ...key });
    expect(period).toMatchObject({ installments: [] });
    expect(audit.log).toHaveBeenCalledTimes(4);
  });

  it('không sửa điện làm thay đổi kỳ sau đang thu dở', async () => {
    const { service, periods } = setup();
    Object.assign(periods[1]!, prices, { total: 3_185_000, startMeter: 400, endMeter: 430, people: 2,
      installments: [{ received: 1_000_000, advance: false }] });
    await expect(service.change(user, 'booking', { ...bill, start: periods[0]!.start, endMeter: 410 }))
      .rejects.toBeInstanceOf(ConflictException);
  });

  it('chỉ gỡ giấy tờ khi hủy hợp đồng thành công, không để mã ảnh trong nhật ký', async () => {
    const { service, booking, periods, tx, cleanup, audit } = setup();
    const person = { name: 'An', type: 'vietnamese', registeredOn: null, registeredUntil: null };
    Object.assign(booking, { residents: [{ ...person, documents: { idFront: 'image-secret' } }] });
    const cancel = { action: 'cancel', reason: 'Nhập nhầm', version: 3 } satisfies LeaseChange;
    await expect(service.change(user, 'booking', cancel)).rejects.toThrow(ConflictException);
    expect(cleanup.run).not.toHaveBeenCalled();
    for (const period of periods) period.total = null;
    await service.change(user, 'booking', cancel);
    expect(tx.set).toHaveBeenCalledWith(expect.objectContaining({ residents: [person], deletedAt: expect.any(Date) }));
    expect(tx.set).toHaveBeenCalledWith({ state: 'retired' });
    expect(cleanup.run).toHaveBeenCalledOnce();
    expect(JSON.stringify(audit.log.mock.calls[0]![2])).not.toContain('image-secret');
  });

  it('tòa tạm dừng vẫn xử lý hóa đơn nhưng không gia hạn, tòa đã xóa không cho ghi', async () => {
    const { service, tx, booking, lease } = setup();
    const row = { booking, lease, active: true, propertyActive: false };
    tx.for.mockResolvedValue([row]);
    await expect(service.change(user, 'booking', {
      action: 'extend', version: 3, prices, checkOut: '2020-04-30',
    })).rejects.toThrow('tạm dừng');
    await service.change(user, 'booking', bill);
    tx.for.mockResolvedValue([{ ...row, archived: new Date() }]);
    await expect(service.change(user, 'booking', bill)).rejects.toThrow('Tòa đã xóa');
  });

  it('lưu riêng hồ sơ, kiểm tra quyền và phiên bản, không sửa hóa đơn hay ghi lịch sử visa vào nhật ký', async () => {
    const { service, tx, access, audit, bookings } = setup();
    const residents = [{ type: 'foreign', name: 'An', visaNumber: 'SECRET-V2', visaExpiry: '2020-03-20',
      visaHistory: [{ visaNumber: 'SECRET-V1', visaExpiry: '2020-02-01' }], registeredOn: null, registeredUntil: null }];
    const body = leaseChangeSchema.parse({ action: 'residents', version: 3, residents });
    await expect(service.change(user, 'booking', { ...body, version: 2 })).rejects.toThrow(ConflictException);
    access.assertPropertyAccess.mockRejectedValueOnce(new ForbiddenException());
    await expect(service.change(user, 'booking', body)).rejects.toThrow(ForbiddenException);
    expect(tx.update).not.toHaveBeenCalled();
    await service.change(user, 'booking', body);
    expect(access.assertPropertyAccess).toHaveBeenCalledWith(user, 'property', 'write', tx);
    expect(tx.set).toHaveBeenCalledExactlyOnceWith({ version: 4, updatedById: user.id, residents });
    expect(bookings.rebuildClosures).not.toHaveBeenCalled();
    expect(audit.log).toHaveBeenCalledWith(tx, user, expect.objectContaining({ changes: { residents: [0, 1] } }));
    expect(JSON.stringify(audit.log.mock.calls[0]![2])).not.toContain('SECRET');
  });

  it('ghi nhận thay đổi hồ sơ mà không đưa số visa vào nhật ký', async () => {
    const { service, tx, booking, audit } = setup();
    Object.assign(booking, { residents: [] });
    const residents = [{ type: 'foreign' as const, name: 'Alex', visaNumber: 'VISA-SECRET',
      registeredOn: null, registeredUntil: null, visaExpiry: '2020-03-20' }];
    await service.change(user, 'booking', {
      action: 'edit', version: 3, prices, residents, initialMeter: 300,
      contact: { guestName: 'Minh', guestPhone: '0900000000', notes: '', whatsapp: '', people: 2, occupants: [] },
    });
    expect(tx.set).toHaveBeenCalledWith(expect.objectContaining({ residents }));
    const entry = audit.log.mock.calls[0]![2];
    expect(entry.changes.residents).toEqual([0, 1]);
    expect(JSON.stringify(entry)).not.toContain('VISA-SECRET');
  });

  it('khóa hợp đồng, lấy chỉ số kỳ trước, tự tính tiền và ghi nhật ký cùng giao dịch', async () => {
    const { service, tx, audit, access } = setup();
    await service.change(user, 'booking', bill);
    expect(access.propertyCondition).toHaveBeenCalledWith(expect.anything(), ['property']);
    expect(access.assertPropertyAccess).toHaveBeenCalledWith(user, 'property', 'write', tx);
    expect(tx.for).toHaveBeenCalledWith('update', expect.anything());
    expect(tx.set).toHaveBeenCalledWith(expect.objectContaining({
      startMeter: 400, endMeter: 430, total: 3_185_000, paidAt: null,
    }));
    expect(tx.set).toHaveBeenCalledWith(expect.objectContaining({ version: 4 }));
    expect(audit.log).toHaveBeenCalledWith(tx, user, expect.objectContaining({
      entityId: 'booking', propertyId: 'property', snapshot: bill,
    }));
  });

  it('không ghi nếu ngoài phạm vi, chỉ được xem hoặc bản ghi đã đổi', async () => {
    const { service, tx, audit, access } = setup();
    tx.for.mockResolvedValueOnce([]);
    await expect(service.change(user, 'booking', bill)).rejects.toBeInstanceOf(NotFoundException);
    access.assertPropertyAccess.mockRejectedValueOnce(new ForbiddenException());
    await expect(service.change(user, 'booking', bill)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.change(user, 'booking', { ...bill, version: 2 })).rejects.toBeInstanceOf(ConflictException);
    expect(tx.set).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it.each(['owner', 'manager', 'staff'] as const)('cho %s sửa điện hai kỳ, giữ giá riêng và lập lại đúng hai hóa đơn', async (role) => {
    const { service, tx, audit, access, periods } = setup();
    const operator = { ...user, role };
    const first = periods[0]!;
    const second = periods[1]!;
    const sent = { sentAt: new Date(), confirmedAt: new Date(), invoiceLanguage: 'en' };
    Object.assign(first, prices, sent, { people: 2 });
    Object.assign(second, prices, sent, {
      rent: 2_000_000, electricityRate: 4_000, people: 3, startMeter: 400, endMeter: 430, total: 2_250_000,
      invoice: { number: 'MS-OLD', guestName: 'Mai', roomName: '101', propertyName: 'Nhà A' },
    });
    periods.push({
      ...second, start: second.end, end: '2020-04-30', fullEnd: '2020-04-30',
      startMeter: 430, endMeter: 450, total: 2_210_000,
    });
    const correction = { ...bill, start: first.start, endMeter: 410 };
    await service.change(operator, 'booking', correction);
    expect(access.assertPropertyAccess).toHaveBeenCalledWith(operator, 'property', 'write', tx);
    const reset = { sentAt: null, confirmedAt: null, invoiceLanguage: null, paidAt: null };
    expect(tx.set).toHaveBeenCalledTimes(3);
    expect(tx.set).toHaveBeenNthCalledWith(1, expect.objectContaining({
      ...reset, startMeter: 300, endMeter: 410, total: 3_465_000,
      invoice: expect.objectContaining({ number: 'MS-BOOKING-20200131-3' }),
    }));
    expect(tx.set).toHaveBeenNthCalledWith(2, {
      ...reset, startMeter: 410, startWater: null, total: 2_210_000,
      invoice: expect.objectContaining({ number: 'MS-BOOKING-20200229-3', guestName: 'Mai', roomName: '101' }),
    });
    expect(tx.set).toHaveBeenNthCalledWith(3, expect.objectContaining({ version: 4 }));
    expect(audit.log).toHaveBeenCalledWith(tx, operator, expect.objectContaining({
      snapshot: correction,
      changes: expect.objectContaining({
        'periods.2020-01-31.endMeter': [400, 410],
        'periods.2020-02-29.startMeter': [400, 410],
        'periods.2020-01-31.total': [3_430_000, 3_465_000],
        'periods.2020-02-29.total': [2_250_000, 2_210_000],
        'periods.2020-02-29.confirmedAt': [sent.confirmedAt.toISOString(), null],
      }),
    }));
  });

  it('không ghi kỳ nào nếu chỉ số vượt số cuối kỳ sau hoặc làm tổng kỳ sau âm', async () => {
    const { service, tx, audit, periods } = setup();
    const second = periods[1]!;
    Object.assign(second, prices, { people: 2, startMeter: 400, endMeter: 430, total: 3_185_000 });
    const correction = { ...bill, start: periods[0]!.start, endMeter: 431 };
    await expect(service.change(user, 'booking', correction)).rejects.toThrow('430 kWh');
    Object.assign(second, { discount: 3_200_000, total: 85_000 });
    await expect(service.change(user, 'booking', { ...correction, endMeter: 430 })).rejects.toThrow('Giảm giá');
    expect(tx.set).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('cho sửa riêng giá kỳ trước mà không đụng tới kỳ đã thu sau đó', async () => {
    const { service, tx, periods } = setup();
    Object.assign(periods[1]!, prices, { people: 2, startMeter: 400, endMeter: 430, total: 3_185_000, paidAt: new Date() });
    await service.change(user, 'booking', {
      ...bill, start: periods[0]!.start, endMeter: 400, prices: { ...prices, discount: 0 },
    });
    expect(tx.set).toHaveBeenCalledTimes(2);
    expect(tx.set).toHaveBeenNthCalledWith(1, expect.objectContaining({ total: 3_530_000 }));
    expect(tx.set).toHaveBeenNthCalledWith(2, expect.objectContaining({ version: 4 }));
  });

  it('không bỏ kỳ, sửa điện liên quan kỳ đã thu hay thu trước khi chốt', async () => {
    const { service, tx, periods } = setup();
    const first = periods[0]!;
    const second = periods[1]!;
    const invalid = (change: LeaseChange) =>
      expect(service.change(user, 'booking', change)).rejects.toBeInstanceOf(BadRequestException);
    await invalid({ action: 'payment', start: bill.start, version: 3, lines: [{ method: 'cash', amount: 100 }] });
    await invalid({ ...bill, endMeter: 399 });
    Object.assign(second, { startMeter: 400, total: 1, endMeter: 430, paidAt: new Date() });
    await expect(service.change(user, 'booking', { ...bill, start: first.start, endMeter: 405 }))
      .rejects.toThrow('Kỳ sau đã thu tiền');
    await expect(service.change(user, 'booking', bill)).rejects.toBeInstanceOf(ConflictException);
    Object.assign(first, { total: null, endMeter: null });
    Object.assign(second, { total: null, startMeter: null, endMeter: null, paidAt: null });
    await invalid(bill);
    expect(tx.set).not.toHaveBeenCalled();
  });

  it('yêu cầu gửi và xác nhận trước khi thu, lưu người thu, phương thức và mã đối soát', async () => {
    const { service, tx, periods } = setup();
    const change = (body: LeaseChange) => service.change(user, 'booking', body);
    const target = { start: bill.start, version: bill.version };
    const payment = { ...target, action: 'payment', lines: [{ method: 'card', amount: 100000, reference: 'GD-231' }] } satisfies LeaseChange;
    const confirm = { ...target, action: 'confirm' } as const;
    const period = periods[1]!;
    Object.assign(period, { total: 100000 });
    await expect(change(confirm)).rejects.toBeInstanceOf(BadRequestException);
    await expect(change(payment)).rejects.toBeInstanceOf(BadRequestException);
    await change({ ...target, action: 'sent', language: 'ru' });
    expect(tx.set).toHaveBeenCalledWith(expect.objectContaining({ invoiceLanguage: 'ru', sentAt: expect.any(Date) }));
    Object.assign(period, { sentAt: new Date() });
    await expect(change(payment)).rejects.toBeInstanceOf(BadRequestException);
    await change(confirm);
    expect(tx.set).toHaveBeenCalledWith({ confirmedAt: expect.any(Date) });
    Object.assign(period, { confirmedAt: new Date() });
    await change(payment);
    expect(tx.set).toHaveBeenCalledWith({
      paidAt: expect.any(Date), paymentMethod: 'card', paymentReference: 'GD-231', collectedBy: user.fullName,
      collection: { lines: payment.lines, received: 100000, retained: 0, returned: 0, forwarded: 0 },
    });
    Object.assign(period, { paidAt: new Date() });
    await expect(change(payment)).rejects.toBeInstanceOf(ConflictException);
    await change({ ...target, action: 'undoPayment' });
    expect(tx.set).toHaveBeenCalledWith({ paidAt: null, paymentMethod: null, paymentReference: null, collectedBy: null, collection: null });
    Object.assign(period, { paidAt: null });
    await change(bill);
    expect(tx.set).toHaveBeenCalledWith(expect.objectContaining({
      invoice: expect.objectContaining({ number: expect.any(String) }), sentAt: null, confirmedAt: null, invoiceLanguage: null,
    }));
  });

  it('tất toán hóa đơn 200.800 đ với 200.000 đ chuyển khoản, ghi nhật ký và hoàn tác', async () => {
    const { service, tx, periods, audit } = setup();
    const period = periods[0]!;
    Object.assign(period, { total: 200_800, confirmedAt: new Date() });
    const line = { method: 'transfer', amount: 200_000, optionId: 'account' } as const;
    const account = { bank: 'VCB', number: '7019', beneficiary: 'Mai' };
    const rows = await tx.for();
    tx.for.mockResolvedValueOnce(rows).mockResolvedValueOnce([
      { id: line.optionId, config: { method: 'transfer', label: 'Chủ nhà', account } },
    ]);
    const key = { start: period.start, version: 3 };
    await service.change(user, 'booking', { ...key, action: 'payment', lines: [line], acceptShortfall: true });
    const update = tx.set.mock.calls[0]![0];
    expect(update).toMatchObject({ paidAt: expect.any(Date), collection: {
      received: 200_000, waived: 800, lines: [{ ...line, account }], retained: 0, returned: 0, forwarded: 0,
    } });
    expect(update).not.toHaveProperty('total');
    expect(audit.log.mock.calls[0]![2].changes.collection).toEqual([null, update.collection]);
    Object.assign(period, update);
    await service.change(user, 'booking', { ...key, action: 'undoPayment' });
    expect(tx.set).toHaveBeenCalledWith(expect.objectContaining({ paidAt: null, collection: null }));
  });

  it('chốt tiền lẻ sau lần thu một phần mà không tạo thêm khoản thu', async () => {
    const { service, tx, periods } = setup();
    const period = periods[0]!;
    const lines = [{ amount: 200_000, method: 'cash' }];
    Object.assign(period, { total: 200_800, confirmedAt: new Date(), installments: [
      { paidAt: '2020-01-31T01:15:00.000Z', received: 200_000, lines, advance: false },
    ] });
    const payment = { version: 3, action: 'payment', start: period.start, lines: [] } satisfies LeaseChange;
    await expect(service.change(user, 'booking', payment)).rejects.toThrow('Chưa thu đủ');
    await service.change(user, 'booking', { ...payment, acceptShortfall: true });
    expect(tx.set.mock.calls[0]![0].collection).toEqual({
      received: 200_000, waived: 800, lines, retained: 0, returned: 0, forwarded: 0,
    });
  });

  it('thu nhiều khoản, chuyển dư, lập lại hóa đơn kỳ sau và hoàn tác cùng giao dịch', async () => {
    const { service, tx, periods, audit } = setup();
    const first = periods[0]!;
    const second = periods[1]!;
    Object.assign(first, { confirmedAt: new Date() });
    Object.assign(second, { total: 3_185_000, startMeter: 400, endMeter: 430, sentAt: new Date(), confirmedAt: new Date() });
    const lines = [{ method: 'cash' as const, amount: 1_500_000 }, { method: 'card' as const, amount: 2_000_000 }];
    const payment = { action: 'payment', start: first.start, version: 3, lines } satisfies LeaseChange;
    await expect(service.change(user, 'booking', payment)).rejects.toThrow('10.000');
    await expect(service.change(user, 'booking', { ...payment, lines: [lines[0]!] })).rejects.toThrow('Chưa thu đủ');
    expect(tx.set).not.toHaveBeenCalled();
    await service.change(user, 'booking', { ...payment, surplus: 'carry' });
    const collection = { lines, received: 3_500_000, forwarded: 70_000, returned: 0, retained: 0 };
    expect(tx.set).toHaveBeenNthCalledWith(1, expect.objectContaining({ collection, paymentMethod: null }));
    expect(tx.set).toHaveBeenNthCalledWith(2, expect.objectContaining({
      credit: 70_000, sentAt: null, confirmedAt: null, invoice: expect.objectContaining({ number: 'MS-BOOKING-20200229-3' }),
    }));
    expect(audit.log).toHaveBeenCalledWith(tx, user, expect.objectContaining({
      changes: expect.objectContaining({ 'periods.2020-02-29.credit': [0, 70_000] }),
    }));
    Object.assign(first, { collection, paidAt: new Date() });
    Object.assign(second, { credit: 70_000, paidAt: new Date() });
    const undo = { action: 'undoPayment', start: first.start, version: 3 } as const;
    tx.set.mockClear();
    await expect(service.change(user, 'booking', undo)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.set).not.toHaveBeenCalled();
    Object.assign(second, { paidAt: null });
    await service.change(user, 'booking', undo);
    expect(tx.set).toHaveBeenNthCalledWith(1, expect.objectContaining({ collection: null, paidAt: null }));
    expect(tx.set).toHaveBeenNthCalledWith(2, expect.objectContaining({ credit: 0, sentAt: null, confirmedAt: null }));
  });

  it('giữ tiền dư khi kỳ tiếp chưa có hóa đơn, không cắt kỳ có tiền dư hoặc chuyển ra ngoài hợp đồng', async () => {
    const { service, tx, periods } = setup();
    const first = periods[0]!;
    const second = periods[1]!;
    Object.assign(first, { confirmedAt: new Date() });
    const payment = {
      action: 'payment', start: first.start, version: 3, lines: [{ method: 'cash', amount: 3_500_000 }], surplus: 'carry',
    } satisfies LeaseChange;
    await service.change(user, 'booking', payment);
    expect(tx.set).toHaveBeenNthCalledWith(2, { credit: 70_000 });
    tx.set.mockClear();
    second.credit = 70_000;
    await expect(service.change(user, 'booking', { action: 'shorten', checkOut: second.start, version: 3 }))
      .rejects.toThrow('Còn tiền dư');
    periods.pop();
    await expect(service.change(user, 'booking', payment)).rejects.toThrow('Chưa có kỳ tiếp theo');
    expect(tx.set).not.toHaveBeenCalled();
  });

  function setupCheckout() {
    const context = setup();
    const { lease, periods } = context;
    Object.assign(lease, { advanceFrom: bill.start, externalDeposit: 2_000_000 });
    Object.assign(periods[0]!, { paidAt: new Date() });
    const last = periods[1]!;
    Object.assign(last, prices, {
      rentStart: null, rent: 0, discount: 0, depositUsed: 2_000_000, credit: 50_000,
      people: 2, startMeter: 400, endMeter: 430, total: 385_000,
      extras: { cleaning: 100_000, damage: 0, note: 'Vệ sinh' },
      invoice: { number: 'MS-OLD', guestName: 'Mai', roomName: '101', propertyName: 'Nhà A' },
      sentAt: new Date(), confirmedAt: new Date(), invoiceLanguage: 'vi', installments: [],
    });
    const extend = { action: 'extend', version: 3, checkOut: '2020-06-30',
      prices: { ...prices, rent: 3_600_000, electricityRate: 5000, waterRate: 0, serviceFee: 0 } } satisfies LeaseChange;
    return { ...context, last, extend };
  }

  it('gia hạn 3 tháng thay quyết toán chưa thu, giữ cọc, tiền dư và phí đã chốt', async () => {
    const { service, last, extend, tx, audit, periods } = setupCheckout();
    await service.change(user, 'booking', extend);
    const update = tx.set.mock.calls[0]![0];
    expect(update).toMatchObject({
      rentStart: '2020-03-31', rentEnd: '2020-04-30', rentFullEnd: '2020-04-30',
      rent: 3_600_000, discount: 100_000, total: 3_785_000, depositUsed: 0, extras: null,
      invoice: { number: 'MS-BOOKING-20200229-3' }, sentAt: null, confirmedAt: null, invoiceLanguage: null, paidAt: null,
    });
    const [newPeriods] = tx.values.mock.calls[0]!;
    expect(newPeriods).toEqual([
      expect.objectContaining({ opening: false, depositCharge: 0, start: '2020-03-31', rentStart: '2020-04-30' }),
      expect.objectContaining({ opening: false, depositCharge: 0, start: '2020-04-30', rentStart: '2020-05-31' }),
      expect.objectContaining({ opening: false, depositCharge: 0, start: '2020-05-31', rentStart: null, end: extend.checkOut }),
    ]);
    expect(audit.log.mock.calls[0]![2].changes).toMatchObject({
      'periods.2020-02-29.depositUsed': [2_000_000, 0],
      'periods.2020-02-29.total': [385_000, 3_785_000],
      'periods.2020-02-29.invoice': [expect.objectContaining({ number: 'MS-OLD' }), update.invoice],
    });
    Object.assign(last, update);
    periods.push(...newPeriods.map((period: object) => ({ ...period, total: null, paidAt: null })));
    const detail = await service.detail(user, 'booking');
    expect(detail.depositHeld).toBe(2_000_000);
    expect(detail.periods[1]).toMatchObject({ credit: 50_000, endMeter: 430, prices: { electricityRate: 3500 } });
    expect(detail.periods[2]?.startMeter).toBe(430);
    expect(detail.periods.at(-1)?.depositUsed).toBe(2_000_000);
  });

  it('gia hạn nửa tháng chỉ chia tiền phòng và giảm giá, giữ nguyên điện nước kỳ cũ', async () => {
    const { service, extend, tx } = setupCheckout();
    await service.change(user, 'booking', { ...extend, checkOut: '2020-04-15' });
    expect(tx.set).toHaveBeenCalledWith(expect.objectContaining({
      rent: 1_800_000, discount: 50_000, total: 2_035_000, rentEnd: '2020-04-15', rentFullEnd: '2020-04-30',
    }));
  });

  it('không thay hóa đơn đang thu dở', async () => {
    const { service, extend, last, tx, audit } = setupCheckout();
    Object.assign(last, { depositUsed: 0, installments: [{ received: 100_000, advance: false }] });
    await expect(service.change(user, 'booking', extend)).rejects.toThrow('hoàn tác');
    expect(tx.set).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('mở kỳ nhận phòng mới nếu đã tất toán', async () => {
    const { service, extend, last, tx } = setupCheckout();
    Object.assign(last, { paidAt: new Date() });
    await service.change(user, 'booking', extend);
    expect(tx.values.mock.calls[0]![0][0]).toMatchObject({ opening: true, depositCharge: 3_600_000 });
    expect(tx.set).not.toHaveBeenCalledWith(expect.objectContaining({ invoice: expect.anything() }));
  });

  it('gia hạn giữ ngày 31, chia kỳ lẻ và trả lỗi 409 khi trùng lịch', async () => {
    const { service, tx, audit } = setup();
    tx.returning.mockRejectedValueOnce({ cause: { code: '23P01' } });
    await expect(service.change(user, 'booking', {
      action: 'extend', prices, version: 3, checkOut: '2020-05-03',
    })).rejects.toBeInstanceOf(ConflictException);
    expect(tx.values).toHaveBeenCalledWith([
      expect.objectContaining({ start: '2020-03-31', end: '2020-04-30' }),
      expect.objectContaining({ start: '2020-04-30', end: '2020-05-03', fullEnd: '2020-05-31' }),
    ]);
    expect(audit.log).not.toHaveBeenCalled();
  });

  const contact = { guestName: 'Minh', guestPhone: '0900000000', notes: '', whatsapp: '', people: 2, occupants: [] };
  const edit = { action: 'edit', version: 3, prices, contact, initialMeter: 300 } satisfies LeaseChange;

  it('sửa ngày nhập nhầm: bỏ mọi kỳ kể cả đã thu, lập lại từ ngày mới và giữ bản cũ trong nhật ký', async () => {
    const { service, tx, audit, periods, bookings } = setup();
    Object.assign(periods[0]!, { paidAt: new Date('2020-03-01T03:00:00Z') });
    await service.change(user, 'booking', { ...edit, initialMeter: 250, checkIn: '2020-02-15', checkOut: '2020-04-15' });
    expect(tx.delete).toHaveBeenCalledTimes(1);
    expect(tx.values).toHaveBeenCalledWith([
      expect.objectContaining({ start: '2020-02-15', end: '2020-03-15', rentStart: '2020-02-15', opening: false }),
      expect.objectContaining({ start: '2020-03-15', end: '2020-04-15', rentStart: '2020-03-15', people: 2 }),
    ]);
    expect(tx.set).toHaveBeenCalledWith(expect.objectContaining({
      initialMeter: 250, anchorDay: 15, advanceFrom: null, externalDeposit: 0,
    }));
    expect(tx.set).toHaveBeenCalledWith(expect.objectContaining({ checkIn: '2020-02-15', checkOut: '2020-04-15', version: 4 }));
    expect(bookings.rebuildClosures).toHaveBeenCalledTimes(1);
    const entry = audit.log.mock.calls[0]![2];
    expect(entry.changes).toMatchObject({ checkIn: ['2020-01-31', '2020-02-15'], checkOut: ['2020-03-31', '2020-04-15'] });
    expect(entry.snapshot.removedPeriods).toEqual([
      expect.objectContaining({ start: '2020-01-31', total: 3_430_000, paidAt: '2020-03-01T03:00:00.000Z' }),
      expect.objectContaining({ start: '2020-02-29', total: null }),
    ]);
  });

  it('sửa ngày hợp đồng thu trước giữ hóa đơn nhận phòng và số cọc cũ', async () => {
    const { service, tx, periods, lease } = setup();
    Object.assign(lease, { advanceFrom: '2020-01-31' });
    (periods as Record<string, unknown>[]).unshift({ ...periods[0]!, opening: true, depositCharge: 5_000_000 });
    await service.change(user, 'booking', { ...edit, checkIn: '2020-03-10', checkOut: '2020-05-10' });
    expect(tx.values).toHaveBeenCalledWith([
      expect.objectContaining({ start: '2020-03-10', opening: true, depositCharge: 5_000_000, rentStart: '2020-03-10' }),
      expect.objectContaining({ start: '2020-03-10', end: '2020-04-10', opening: false, rentStart: '2020-04-10' }),
      expect.objectContaining({ start: '2020-04-10', end: '2020-05-10', rentStart: null, rent: 0 }),
    ]);
    expect(tx.set).toHaveBeenCalledWith(expect.objectContaining({ advanceFrom: '2020-03-10', anchorDay: 10 }));
  });

  it('giữ nguyên các kỳ khi không đổi ngày, không đổi ngày khi phòng tạm dừng', async () => {
    const { service, tx, booking, lease, bookings } = setup();
    await service.change(user, 'booking', { ...edit, checkIn: booking.checkIn, checkOut: booking.checkOut });
    await expect(service.change(user, 'booking', { ...edit, initialMeter: 250 })).rejects.toThrow('chỉ số điện ban đầu');
    expect(tx.delete).not.toHaveBeenCalled();
    expect(bookings.rebuildClosures).not.toHaveBeenCalled();
    tx.for.mockResolvedValue([{ booking, lease, active: false, propertyActive: true }]);
    await expect(service.change(user, 'booking', { ...edit, checkIn: '2020-02-15', checkOut: '2020-04-15' }))
      .rejects.toThrow('tạm dừng');
    expect(tx.delete).not.toHaveBeenCalled();
  });

  it('hoàn cọc khi quyết toán phải ghi phương thức và mã giao dịch', async () => {
    const { service, tx, periods, lease } = setup();
    Object.assign(lease, { advanceFrom: '2020-01-31', externalDeposit: 5_000_000 });
    Object.assign(periods[0]!, { paidAt: new Date() });
    Object.assign(periods[1]!, {
      rentStart: null, total: 3_000_000, depositUsed: 5_000_000, startMeter: 400, endMeter: 430,
      sentAt: new Date(), confirmedAt: new Date(),
    });
    const payment = { action: 'payment', start: periods[1]!.start, version: 3, lines: [] } satisfies LeaseChange;
    await expect(service.change(user, 'booking', payment)).rejects.toThrow('hoàn lại');
    const refund = { method: 'transfer', reference: 'FT-001' } as const;
    await service.change(user, 'booking', { ...payment, refund });
    expect(tx.set).toHaveBeenCalledWith(expect.objectContaining({
      paymentMethod: null,
      collection: { lines: [], received: -2_000_000, returned: 2_000_000, forwarded: 0, retained: 0, refund },
    }));
  });

  const fees = [
    { name: 'Gửi xe', amount: 100_000, per: 'unit' as const, quantity: 2 },
    { name: 'Rác', amount: 10_000, per: 'person' as const, quantity: 1 },
  ];
  const metered = { ...prices, waterPerPerson: false, waterMetered: true, waterRate: 15_000 };

  it('lập hóa đơn nước theo đồng hồ và khoản phí khác, giữ cách tính đang lưu khi ứng dụng cũ không gửi', async () => {
    const { service, tx, periods, lease } = setup();
    Object.assign(lease, { initialWater: 20 });
    Object.assign(periods[1]!, metered, { otherFees: fees });
    // Kỳ trước tính nước theo phòng nên số nước đầu kỳ lấy từ lúc bàn giao.
    const total = 3_000_000 + 30 * 3_500 + 6 * 15_000 + 80_000 + 200_000 + 20_000 - 100_000;
    await service.change(user, 'booking', { ...bill, prices: { ...metered, otherFees: fees }, endWater: 26 });
    expect(tx.set).toHaveBeenNthCalledWith(1, expect.objectContaining({
      startMeter: 400, endMeter: 430, startWater: 20, endWater: 26, waterMetered: true, otherFees: fees, total,
    }));
    tx.set.mockClear();
    const { waterMetered: _metered, otherFees: _fees, ...legacy } = metered;
    await service.change(user, 'booking', { ...bill, prices: legacy, endWater: 26 });
    expect(tx.set).toHaveBeenNthCalledWith(1, expect.objectContaining({ waterMetered: true, otherFees: fees, total }));
    await expect(service.change(user, 'booking', { ...bill, prices: metered }))
      .rejects.toThrow('Nhập chỉ số nước cuối kỳ');
    await expect(service.change(user, 'booking', { ...bill, prices: metered, endWater: 19 }))
      .rejects.toThrow('Chỉ số nước cuối kỳ phải bằng hoặc lớn hơn đầu kỳ');
  });

  it('không cho hóa đơn nhận phòng có khoản phí khác', async () => {
    const { service, periods } = setup();
    (periods as Record<string, unknown>[]).unshift({ ...periods[0]!, opening: true, depositCharge: 3_000_000, startMeter: null, endMeter: null, total: null });
    await expect(service.change(user, 'booking', {
      ...bill, start: '2020-01-31', opening: true, endMeter: 300,
      prices: { ...prices, electricityRate: 0, waterRate: 0, serviceFee: 0, otherFees: fees },
    })).rejects.toThrow('Hóa đơn nhận phòng chỉ gồm tiền phòng sau giảm giá và tiền cọc');
  });

  it('sửa số nước cuối kỳ thì lập lại hóa đơn kỳ sau tính theo đồng hồ, kể cả khi số điện giữ nguyên', async () => {
    const { service, tx, periods, lease, audit } = setup();
    const [first, second] = periods;
    Object.assign(lease, { initialWater: 20 });
    Object.assign(first!, metered, { people: 2, startWater: 20, endWater: 25, total: 3_405_000 });
    Object.assign(second!, metered, {
      people: 2, startMeter: 400, endMeter: 430, startWater: 25, endWater: 31, total: 3_175_000,
      sentAt: new Date(), confirmedAt: new Date(), invoiceLanguage: 'vi',
    });
    await service.change(user, 'booking', { ...bill, start: first!.start, prices: metered, endMeter: 400, endWater: 27 });
    expect(tx.set).toHaveBeenNthCalledWith(1, expect.objectContaining({ startWater: 20, endWater: 27, total: 3_435_000 }));
    expect(tx.set).toHaveBeenNthCalledWith(2, expect.objectContaining({
      startMeter: 400, startWater: 27, total: 3_145_000, sentAt: null, confirmedAt: null,
    }));
    expect(audit.log.mock.calls[0]![2].changes).toMatchObject({
      'periods.2020-01-31.endWater': [25, 27], 'periods.2020-02-29.startWater': [25, 27],
    });
    await expect(service.change(user, 'booking', { ...bill, start: first!.start, prices: metered, endMeter: 400, endWater: 32 }))
      .rejects.toThrow('31 m³');
  });

  it('chỉ sửa chỉ số nước ban đầu khi chưa có hóa đơn tính nước theo đồng hồ', async () => {
    const { service, tx, periods } = setup();
    await service.change(user, 'booking', { ...edit, prices: metered, initialWater: 12 });
    expect(tx.set).toHaveBeenCalledWith(expect.objectContaining({ initialWater: 12, waterMetered: true }));
    // Cập nhật cả kỳ chưa lập sang tính theo đồng hồ.
    expect(tx.set).toHaveBeenCalledWith(expect.objectContaining({ waterMetered: true, waterRate: 15_000 }));
    Object.assign(periods[0]!, metered, { startWater: 0, endWater: 4 });
    await expect(service.change(user, 'booking', { ...edit, prices: metered, initialWater: 13 }))
      .rejects.toThrow('không thể đổi chỉ số nước ban đầu');
  });

  it('đổi cách tính nước mặc định thì cập nhật cả hai cột cho kỳ chưa lập', async () => {
    const { service, tx, lease } = setup();
    Object.assign(lease, { waterPerPerson: false });
    await service.change(user, 'booking', { ...edit, prices: { ...prices, waterPerPerson: false, waterMetered: true } });
    expect(tx.set).toHaveBeenCalledWith({ waterMetered: true, waterPerPerson: false });
  });

  const unbilled = {
    startMeter: null, endMeter: null, startWater: null, endWater: null, total: null, depositUsed: 0, extras: null,
    invoice: null, invoiceLanguage: null, sentAt: null, confirmedAt: null,
  };

  /** Kỳ cuối đã trả sớm ngày 15/03 và đã lập hóa đơn trả phòng (chưa thu). */
  function setupEarlyCheckout() {
    const context = setup();
    const { booking, lease, periods } = context;
    booking.checkOut = '2020-03-15';
    Object.assign(lease, { anchorDay: 15 });
    Object.assign(periods[0]!, { paidAt: new Date(), confirmedAt: new Date() });
    const last = periods[1]!;
    Object.assign(last, prices, {
      end: '2020-03-15', fees: { water: 'full', service: 'daily' }, people: 2,
      serviceFee: 40_000, startMeter: 400, endMeter: 430, total: 3_195_000,
      invoice: { number: 'MS-OLD' }, invoiceLanguage: 'vi', sentAt: new Date(), confirmedAt: new Date(), installments: [],
    });
    return { ...context, last };
  }

  it('dời lại ngày trả sớm khi hóa đơn trả phòng chưa thu: hủy hóa đơn, lấy lại đơn giá tháng, giữ kỳ đã thu', async () => {
    const { service, tx, audit, last } = setupEarlyCheckout();
    await service.change(user, 'booking', leaseChangeSchema.parse({
      action: 'shorten', version: 3, checkOut: '2020-03-20', fees: { water: 'daily', service: 'daily' },
    }));
    expect(tx.delete).not.toHaveBeenCalled();
    // Nước đủ tháng không chia nên giữ nguyên, dịch vụ đã chia theo ngày lấy lại đơn giá tháng.
    expect(tx.set).toHaveBeenNthCalledWith(1, {
      end: '2020-03-20', fees: { water: 'daily', service: 'daily' }, ...unbilled, serviceFee: 80_000, otherFees: [],
    });
    expect(tx.set).toHaveBeenNthCalledWith(2, { anchorDay: 20 });
    expect(tx.set).toHaveBeenCalledWith(expect.objectContaining({ checkOut: '2020-03-20', version: 4 }));
    const entry = audit.log.mock.calls[0]![2];
    expect(entry.changes).toMatchObject({ checkOut: ['2020-03-15', '2020-03-20'], 'periods.2020-02-29.total': [3_195_000, null] });
    expect(entry.snapshot.removedPeriods).toEqual([expect.objectContaining({ start: '2020-02-29', total: 3_195_000 })]);
    tx.set.mockClear();
    // Dời sớm hơn nữa trong cùng kỳ cũng được, kỳ chưa lập chỉ đổi ngày.
    Object.assign(last, { ...unbilled, end: '2020-03-20' });
    await service.change(user, 'booking', { action: 'shorten', version: 3, checkOut: '2020-03-08' });
    expect(tx.set).toHaveBeenNthCalledWith(1, { end: '2020-03-08', fees: { water: 'full', service: 'daily' } });
  });

  it('không dời ngày trả khi hóa đơn trả phòng đã thu hoặc quá cuối kỳ cuối', async () => {
    const { service, tx, last } = setupEarlyCheckout();
    await expect(service.change(user, 'booking', { action: 'shorten', version: 3, checkOut: '2020-04-02' }))
      .rejects.toThrow('Gia hạn');
    Object.assign(last, { paidAt: new Date() });
    await expect(service.change(user, 'booking', { action: 'shorten', version: 3, checkOut: '2020-03-20' }))
      .rejects.toBeInstanceOf(ConflictException);
    await expect(service.change(user, 'booking', { action: 'shorten', version: 3, checkOut: '2020-03-10' }))
      .rejects.toThrow('đã thu tiền');
    await expect(service.change(user, 'booking', { action: 'shorten', version: 3, checkOut: '2020-03-15' }))
      .rejects.toThrow('trùng ngày trả');
    expect(tx.set).not.toHaveBeenCalled();
  });

  it('trả sớm vào kỳ đã lập chưa thu thì hủy hóa đơn kỳ đó, không cắt kỳ đã thu', async () => {
    const { service, tx, periods } = setup();
    Object.assign(periods[0]!, { paidAt: new Date(), confirmedAt: new Date() });
    Object.assign(periods[1]!, prices, { people: 2, startMeter: 400, endMeter: 430, total: 3_185_000 });
    await service.change(user, 'booking', { action: 'shorten', version: 3, checkOut: '2020-03-10' });
    expect(tx.delete).toHaveBeenCalledTimes(1);
    // Hóa đơn đủ tháng lưu đơn giá tháng nên giữ nguyên, kỳ lẻ mới tự chia theo ngày khi lập lại.
    expect(tx.set).toHaveBeenNthCalledWith(1, { end: '2020-03-10', fees: { water: 'daily', service: 'daily' }, ...unbilled });
    tx.set.mockClear();
    await expect(service.change(user, 'booking', { action: 'shorten', version: 3, checkOut: '2020-02-20' }))
      .rejects.toThrow('Ngày trả mới cắt vào kỳ đã thu tiền');
    expect(tx.set).not.toHaveBeenCalled();
  });

  it('sửa ngày kết thúc giữ hóa đơn đã lập và đã thu, kéo kỳ trả sớm về đủ tháng rồi thêm kỳ theo mốc cũ', async () => {
    const { service, tx, audit, last, bookings } = setupEarlyCheckout();
    Object.assign(last, unbilled);
    await service.change(user, 'booking', leaseChangeSchema.parse({ ...edit, checkOut: '2020-05-31' }));
    expect(tx.delete).not.toHaveBeenCalled();
    expect(tx.set).toHaveBeenCalledWith({ end: '2020-03-31', fees: null });
    expect(tx.values).toHaveBeenCalledWith([
      expect.objectContaining({ start: '2020-03-31', end: '2020-04-30', fullEnd: '2020-04-30', rentStart: '2020-03-31' }),
      expect.objectContaining({ start: '2020-04-30', end: '2020-05-31', fullEnd: '2020-05-31', people: 2 }),
    ]);
    expect(tx.set).toHaveBeenCalledWith({ anchorDay: 31 });
    expect(tx.set).toHaveBeenCalledWith(expect.objectContaining({ checkOut: '2020-05-31' }));
    expect(bookings.rebuildClosures).toHaveBeenCalledTimes(1);
    expect(audit.log.mock.calls[0]![2].changes).toMatchObject({
      checkOut: ['2020-03-15', '2020-05-31'], anchorDay: [15, 31], 'periods.2020-02-29.end': ['2020-03-15', '2020-03-31'],
    });
  });

  it('sửa ngày kết thúc sớm hơn không được cắt kỳ đã thu, chỉ gửi checkOut là dời ngày trả', async () => {
    const { service, tx, periods } = setup();
    Object.assign(periods[0]!, { paidAt: new Date(), confirmedAt: new Date() });
    await expect(service.change(user, 'booking', leaseChangeSchema.parse({ ...edit, checkOut: '2020-02-15' })))
      .rejects.toThrow('Ngày trả mới cắt vào kỳ đã thu tiền');
    expect(tx.delete).not.toHaveBeenCalled();
    await service.change(user, 'booking', leaseChangeSchema.parse({ ...edit, checkOut: '2020-03-20' }));
    expect(tx.delete).toHaveBeenCalledTimes(1);
    expect(tx.set).toHaveBeenCalledWith({ end: '2020-03-20', fees: { water: 'daily', service: 'daily' } });
    expect(() => leaseChangeSchema.parse({ ...edit, checkIn: '2020-02-01' })).toThrow();
  });

  it('xóa hóa đơn kỳ lẻ lấy lại đơn giá tháng cho mục đã chia theo ngày', async () => {
    const { service, tx, periods, lease } = setup();
    Object.assign(lease, { serviceFee: 90_000 });
    Object.assign(periods[1]!, prices, {
      end: '2020-03-15', fees: { water: 'daily', service: 'full' }, waterRate: 25_000, people: 2,
      startMeter: 400, endMeter: 430, total: 3_000_000,
    });
    await service.change(user, 'booking', { action: 'unbill', version: 3, start: periods[1]!.start });
    expect(tx.set).toHaveBeenNthCalledWith(1, { ...unbilled, waterRate: 50_000, waterPerPerson: true, waterMetered: false });
  });
});
