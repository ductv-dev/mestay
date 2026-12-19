import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { LeaseChange, LeasePrices } from '@mestay/shared';
import { describe, expect, it, vi } from 'vitest';
import type { TenantUser } from '../common/request-user';
import { LeasesService } from './leases.service';

const user: TenantUser = {
  id: 'staff', fullName: 'Lễ tân', role: 'staff', tenantId: 'tenant', ip: null, userAgent: null,
};
const prices: LeasePrices = {
  rent: 3_000_000, electricityRate: 3500, waterRate: 50_000, waterPerPerson: true, serviceFee: 80_000, discount: 100_000,
};
const bill = {
  action: 'bill', version: 3, start: '2020-02-29', people: 2, prices, endMeter: 430, paid: false,
} satisfies LeaseChange;

function setup() {
  const booking = { id: 'booking', propertyId: 'property', tenantId: user.tenantId, version: 3,
    checkIn: '2020-01-31', checkOut: '2020-03-31', adults: 2 };
  const lease = { bookingId: booking.id, propertyId: booking.propertyId, tenantId: user.tenantId,
    initialMeter: 300, anchorDay: 31, ...prices };
  const periods = [
    { start: booking.checkIn, end: bill.start, fullEnd: bill.start, startMeter: 300, endMeter: 400, total: 2_500_000, paidAt: null },
    { start: bill.start, end: booking.checkOut, fullEnd: booking.checkOut, startMeter: null, endMeter: null, total: null, paidAt: null },
  ];
  const tx = {
    select: vi.fn().mockReturnThis(), from: vi.fn().mockReturnThis(), innerJoin: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(), orderBy: vi.fn().mockResolvedValue(periods),
    for: vi.fn().mockResolvedValue([{ booking, lease, active: true }]),
    update: vi.fn().mockReturnThis(), set: vi.fn().mockReturnThis(), returning: vi.fn().mockResolvedValue([booking]),
    insert: vi.fn().mockReturnThis(), values: vi.fn(),
  };
  const db = { transaction: (run: (transaction: typeof tx) => Promise<unknown>) => run(tx) };
  const access = {
    propertyScope: vi.fn().mockResolvedValue(['property']), propertyCondition: vi.fn(), assertPropertyAccess: vi.fn(),
  };
  const audit = { log: vi.fn() };
  const bookings = { rebuildClosures: vi.fn() };
  const args = [db, access, audit, bookings] as unknown as ConstructorParameters<typeof LeasesService>;
  return { service: new LeasesService(...args), access, audit, tx, periods };
}

describe('Hợp đồng thuê tháng', () => {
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

  it('không bỏ kỳ, sửa điện liên kỳ, chốt lại kỳ đã thu hay thu trước khi chốt', async () => {
    const { service, tx, periods } = setup();
    const first = periods[0]!;
    const second = periods[1]!;
    const invalid = (change: LeaseChange) =>
      expect(service.change(user, 'booking', change)).rejects.toBeInstanceOf(BadRequestException);
    await invalid({ action: 'payment', start: bill.start, version: 3, paid: true });
    await invalid({ ...bill, endMeter: 399 });
    Object.assign(second, { startMeter: 400, total: 1, endMeter: 430, paidAt: new Date() });
    await invalid({ ...bill, start: first.start, endMeter: 405 });
    await expect(service.change(user, 'booking', bill)).rejects.toBeInstanceOf(ConflictException);
    Object.assign(first, { total: null, endMeter: null });
    Object.assign(second, { total: null, startMeter: null, endMeter: null, paidAt: null });
    await invalid(bill);
    expect(tx.set).not.toHaveBeenCalled();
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
});
