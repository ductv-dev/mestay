import { ConflictException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { ROLES_KEY } from '../common/decorators';
import type { TenantUser } from '../common/request-user';
import { RoomsController } from '../rooms/rooms.controller';
import { PropertiesController } from './properties.controller';
import { PropertiesService } from './properties.service';

const owner: TenantUser = {
  id: 'owner', tenantId: 'tenant', role: 'owner', fullName: 'Chủ tòa', ip: null, userAgent: null,
};

function setup() {
  const tx = {
    select: vi.fn().mockReturnThis(), from: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(),
    for: vi.fn().mockResolvedValue([{ id: 'property', name: 'Tòa A' }]), leftJoin: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue([]), update: vi.fn().mockReturnThis(), set: vi.fn().mockReturnThis(),
    delete: vi.fn().mockReturnThis(), returning: vi.fn().mockResolvedValue([]),
  };
  const db = { transaction: (run: (transaction: typeof tx) => Promise<void>) => run(tx) };
  const access = { assertPropertyAccess: vi.fn() };
  const audit = { log: vi.fn() };
  const args = [db, access, audit, { within: (_tx: unknown, _tenantId: string, _limit: string, write: () => Promise<unknown>) => write() }] as unknown as ConstructorParameters<typeof PropertiesService>;
  return { tx, access, audit, service: new PropertiesService(...args) };
}

describe('Quản lý tòa', () => {
  it('chỉ chủ đầu tư được dừng và xóa tòa, quản lý được tạo phòng hàng loạt', () => {
    expect(Reflect.getMetadata(ROLES_KEY, PropertiesController.prototype.update)).toEqual(['owner']);
    expect(Reflect.getMetadata(ROLES_KEY, PropertiesController.prototype.remove)).toEqual(['owner']);
    expect(Reflect.getMetadata(ROLES_KEY, RoomsController.prototype.createBulk)).toEqual(['owner', 'manager']);
  });

  it('từ chối khi đã xóa hoặc còn lịch hay kỳ chưa thu', async () => {
    const { service, tx, audit } = setup();
    tx.for.mockResolvedValueOnce([]);
    await expect(service.remove(owner, 'property')).rejects.toBeInstanceOf(NotFoundException);
    tx.limit.mockResolvedValueOnce([{ id: 'booking' }]);
    await expect(service.remove(owner, 'property')).rejects.toBeInstanceOf(ConflictException);
    expect(tx.update).not.toHaveBeenCalled();
    expect(tx.delete).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('khóa tòa, xóa mềm cả phòng, thu hồi quyền và ghi nhật ký cùng giao dịch', async () => {
    const { service, tx, access, audit } = setup();
    await service.remove(owner, 'property');
    expect(access.assertPropertyAccess).toHaveBeenCalledWith(owner, 'property', 'write', tx);
    expect(tx.for).toHaveBeenCalledWith('update');
    expect(tx.set).toHaveBeenCalledTimes(2);
    expect(tx.set.mock.calls[0]).toEqual([{ isActive: false, deletedAt: expect.any(Date) }]);
    expect(tx.set.mock.calls[1]).toEqual(tx.set.mock.calls[0]);
    expect(tx.delete).toHaveBeenCalledOnce();
    expect(audit.log).toHaveBeenCalledWith(tx, owner, expect.objectContaining({
      action: 'delete', entityId: 'property', propertyId: 'property',
    }));
  });
});

describe('Tắt thuê ngày hoặc thuê tháng của tòa', () => {
  function featureSetup(pending: boolean) {
    const tx = {
      select: vi.fn().mockReturnThis(), from: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(),
      leftJoin: vi.fn().mockReturnThis(), update: vi.fn().mockReturnThis(), set: vi.fn().mockReturnThis(),
      for: vi.fn().mockResolvedValue([{ features: ['daily', 'monthly'] }]),
      limit: vi.fn().mockResolvedValue(pending ? [{ id: 'lease' }] : []),
      returning: vi.fn().mockResolvedValue([{ id: 'property', features: ['daily'] }]),
    };
    const db = { transaction: (run: (transaction: typeof tx) => Promise<void>) => run(tx) };
    const access = { assertProperty: vi.fn().mockResolvedValue({ id: 'property', features: ['daily', 'monthly'] }) };
    const audit = { log: vi.fn() };
    const args = [db, access, audit, {}] as unknown as ConstructorParameters<typeof PropertiesService>;
    const service = new PropertiesService(...args);
    vi.spyOn(service, 'get').mockResolvedValue({} as Awaited<ReturnType<PropertiesService['get']>>);
    return { service, tx, audit };
  }

  it('từ chối khi tòa còn hợp đồng đang chạy hoặc kỳ chưa thu', async () => {
    const { service, tx, audit } = featureSetup(true);
    await expect(service.update(owner, 'property', { features: ['daily'] })).rejects.toThrow(/hợp đồng thuê tháng/);
    expect(tx.for).toHaveBeenCalledWith('no key update');
    expect(tx.update).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('tắt được khi không còn lượt thuê đó và ghi nhật ký', async () => {
    const { service, tx, audit } = featureSetup(false);
    await service.update(owner, 'property', { features: ['daily'] });
    expect(tx.set).toHaveBeenCalledWith({ features: ['daily'] });
    expect(audit.log).toHaveBeenCalledWith(tx, owner, expect.objectContaining({
      action: 'update', entityType: 'property', changes: { features: [['daily', 'monthly'], ['daily']] },
    }));
  });

  it('không kiểm tra lượt thuê khi chỉ bật thêm tính năng', async () => {
    const { service, tx } = featureSetup(true);
    tx.for.mockResolvedValueOnce([{ features: ['daily'] }]);
    await service.update(owner, 'property', { features: ['daily', 'monthly'] });
    expect(tx.limit).not.toHaveBeenCalled();
    expect(tx.update).toHaveBeenCalledOnce();
  });
});
