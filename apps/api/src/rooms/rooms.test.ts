import { ConflictException } from '@nestjs/common';
import { roomDeleteSchema } from '@mestay/shared';
import { describe, expect, it, vi } from 'vitest';
import { ROLES_KEY } from '../common/decorators';
import type { TenantUser } from '../common/request-user';
import { RoomsController } from './rooms.controller';
import { RoomsService } from './rooms.service';

const owner: TenantUser = {
  id: 'owner', tenantId: 'tenant', role: 'owner', fullName: 'Chủ home', ip: null, userAgent: null,
};
const room = { id: 'room', propertyId: 'property', name: '101' };

function setup({ blocked = false, history = false, moved = false } = {}) {
  const tx = {
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    for: vi.fn().mockResolvedValue([room]),
    orderBy: vi.fn().mockResolvedValue(blocked ? [{ id: 'b' }] : []),
    limit: vi.fn().mockResolvedValueOnce(history ? [{ id: 'b' }] : []).mockResolvedValueOnce(moved ? [{ id: 1 }] : []),
    delete: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    set: vi.fn().mockReturnThis(),
  };
  const db = { transaction: (run: (arg: typeof tx) => Promise<void>) => run(tx) };
  const access = { assertRoom: vi.fn().mockResolvedValue(room), propertyScope: () => null, propertyCondition: vi.fn() };
  const audit = { log: vi.fn() };
  const deps = [db, {}, access, audit, {}, {}, { within: (_tx: unknown, _tenantId: string, _limit: string, write: () => Promise<unknown>) => write() }] as unknown as ConstructorParameters<typeof RoomsService>;
  return { service: new RoomsService(...deps), tx, access, audit };
}

describe('Xóa phòng', () => {
  it('chỉ chủ đầu tư được xem trước và xóa phòng', () => {
    for (const fn of [RoomsController.prototype.checkDeletion, RoomsController.prototype.remove]) {
      expect(Reflect.getMetadata(ROLES_KEY, fn)).toEqual(['owner']);
    }
    expect(roomDeleteSchema.safeParse({}).success).toBe(false);
    expect(roomDeleteSchema.safeParse({ mode: 'blocked' }).success).toBe(false);
  });

  it.each([
    { blocked: true, mode: 'permanent' },
    { blocked: true, mode: 'archive' },
    { history: true, mode: 'permanent' },
    { moved: true, mode: 'permanent' },
    { history: false, mode: 'archive' },
  ] as const)('từ chối nếu còn lịch hoặc cách xóa không khớp %o', async (options) => {
    const { service, tx, audit } = setup(options);
    await expect(service.remove(owner, room.id, options.mode)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.delete).not.toHaveBeenCalled();
    expect(tx.update).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it.each(['archive', 'permanent'] as const)('khóa phòng và ghi nhật ký trong giao dịch %s', async (mode) => {
    const { service, tx, access, audit } = setup({ history: mode === 'archive' });
    await service.remove(owner, room.id, mode);
    expect(access.assertRoom).toHaveBeenCalledWith(owner, room.id, 'write');
    expect(tx.for).toHaveBeenCalledWith('update');
    expect(tx.delete).toHaveBeenCalledTimes(mode === 'permanent' ? 1 : 0);
    if (mode === 'archive') expect(tx.set).toHaveBeenCalledWith({ isActive: false, deletedAt: expect.anything() });
    expect(audit.log).toHaveBeenCalledWith(tx, owner, expect.objectContaining({
      action: 'delete', entityType: 'room', entityId: room.id, snapshot: expect.objectContaining({ mode }),
    }));
  });
});
