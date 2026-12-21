import { describe, expect, it, vi } from 'vitest';
import type { TenantUser } from '../common/request-user';
import { BookingsService } from './bookings.service';

const user: TenantUser = {
  id: 'staff', fullName: 'Nhân viên', role: 'staff', tenantId: 'tenant', ip: null, userAgent: null,
};
const stay = {
  bookingId: 'first', propertyId: 'home', roomId: 'room', kind: 'monthly', guestName: 'Mai', phone: '0900000000',
  occupants: [{ name: 'Alex', phone: '0900000001' }],
  residents: [
    { name: 'Mai', type: 'vietnamese', registeredOn: '2026-10-01', registeredUntil: '2026-12-31' },
    { name: 'ALEX', type: 'foreign', visaExpiry: '2026-12-24', visaNumber: 'PRIVATE',
      registeredUntil: '2026-12-19', registeredOn: '2026-10-01', documents: { passport: 'PRIVATE' } },
  ],
};
function setup(viewOnly: boolean) {
  const db = {
    select: vi.fn().mockReturnThis(), from: vi.fn().mockReturnThis(), innerJoin: vi.fn().mockReturnThis(),
    leftJoin: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockResolvedValue([stay, { ...stay, bookingId: 'next', kind: 'reservation', occupants: null }]),
  };
  const access = {
    propertyAccess: vi.fn().mockResolvedValue({ scope: ['home'], readOnly: new Set(viewOnly ? ['home'] : []) }),
    propertyCondition: vi.fn(),
  };
  const service = new BookingsService(...[db, access, {}, {}, {}] as unknown as ConstructorParameters<typeof BookingsService>);
  return { service, access };
}

describe('Danh sách khách lưu trú', () => {
  it('tách từng lượt ở, ghép người ở cùng trong phòng và chỉ trả hạn giấy tờ', async () => {
    const { service, access } = setup(false);
    const result = await service.guests(user, { status: 'all' });
    expect(access.propertyCondition).toHaveBeenCalledWith(expect.anything(), ['home']);
    expect(result).toHaveLength(4);
    expect(result[1]).toMatchObject({ bookingId: 'first', phone: '0900000001', visaExpiry: '2026-12-24' });
    expect(result[3]).toMatchObject({ bookingId: 'next', phone: null, registeredUntil: '2026-12-19' });
    expect(JSON.stringify(result)).not.toContain('PRIVATE');
  });

  it('quyền chỉ xem tòa không trả thông tin người ở cùng, visa hoặc đăng ký', async () => {
    const { service } = setup(true);
    const result = await service.guests(user, { status: 'current' });
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ name: 'Mai', readOnly: true, visaExpiry: null, registeredUntil: null, registeredOn: null });
    expect(JSON.stringify(result)).not.toContain('ALEX');
  });
});
