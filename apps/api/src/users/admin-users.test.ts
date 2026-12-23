import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { JwtService } from '@nestjs/jwt';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../auth/auth.service';
import type { RequestUser } from '../common/request-user';
import { UsersService } from './users.service';

const actor: RequestUser = {
  id: 'admin', tenantId: null, role: 'super_admin', fullName: 'Quản trị', ip: null, userAgent: null,
};
const admin = { ...actor, tenantId: 'tenant' };
const owner = { ...admin, role: 'owner' as const, id: 'owner' };

function setup() {
  const tx = {
    select: vi.fn().mockReturnThis(), from: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(), set: vi.fn().mockReturnThis(), returning: vi.fn().mockResolvedValue([{ id: 'employee' }]),
    delete: vi.fn().mockReturnThis(), for: vi.fn().mockResolvedValue([{ isActive: true, lockedUntil: null, failedLoginCount: 0 }]),
  };
  const db = { ...tx, transaction: (run: (transaction: typeof tx) => Promise<unknown>) => run(tx) };
  const audit = { log: vi.fn() };
  const service = new UsersService(db as never, audit as never, { within: (_tx: unknown, _tenantId: string, _limit: string, write: () => Promise<unknown>) => write() } as never);
  return { service, db, tx, audit };
}

describe('Super Admin quản lý người dùng', () => {
  it('chỉ nhận quản trị hệ thống, kiểm tra khách hàng và giữ đúng người thao tác khi ghi nhật ký', async () => {
    const { service, db } = setup();
    await expect(service.adminScope(owner, 'tenant')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.adminScope(admin, 'tenant')).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.select).not.toHaveBeenCalled();
    db.where.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 'tenant' }]);
    await expect(service.adminScope(actor, 'missing')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.adminScope(actor, 'tenant')).resolves.toEqual(admin);
  });

  it('đặt lại mật khẩu thu hồi phiên, giữ khóa thủ công, không ghi mật khẩu vào nhật ký', async () => {
    const { service, tx, audit } = setup();
    await service.resetPassword(admin, 'employee', 'new-test-password');
    const fields = tx.set.mock.calls[0]![0];
    expect(fields.passwordHash).not.toEqual('new-test-password');
    expect(fields).toMatchObject({ sessionVersion: expect.anything(), lockedUntil: null, failedLoginCount: 0 });
    expect(fields).not.toHaveProperty('isActive');
    expect(tx.set).toHaveBeenCalledWith({ revokedAt: expect.any(Date) });
    expect(audit.log).toHaveBeenCalledWith(tx, admin, {
      action: 'update', entityType: 'user', entityId: 'employee', snapshot: { action: 'resetPassword' },
    });
  });

  it('không cấp cho chủ đầu tư quyền xóa hoặc đặt lại mật khẩu', async () => {
    const { service, tx } = setup();
    await expect(service.resetPassword(owner, 'employee', 'new-test-password')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.remove(owner, 'employee')).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.update).not.toHaveBeenCalled();
  });

  it('khóa và xóa đều thu hồi phiên, xóa mềm thu hồi thêm quyền tòa', async () => {
    const { service, tx, audit } = setup();
    await service.setActive(admin, 'employee', false);
    expect(tx.set).toHaveBeenCalledWith(expect.objectContaining({ isActive: false, sessionVersion: expect.anything() }));
    expect(tx.delete).not.toHaveBeenCalled();
    await service.remove(admin, 'employee');
    expect(tx.set).toHaveBeenCalledWith(expect.objectContaining({ isActive: false, deletedAt: expect.any(Date) }));
    expect(tx.delete).toHaveBeenCalledTimes(1);
    expect(audit.log).toHaveBeenCalledWith(tx, admin, expect.objectContaining({ action: 'delete', entityId: 'employee' }));
  });

  it('không thu hồi nhầm phiên hay ghi thành công khi người dùng không thuộc khách hàng', async () => {
    const { service, tx, audit } = setup();
    tx.returning.mockResolvedValueOnce([]);
    await expect(service.remove(admin, 'missing')).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.set).toHaveBeenCalledTimes(1);
    expect(tx.delete).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('không chấp nhận lại token cũ sau khi mở khóa hoặc đổi mật khẩu trong cùng một giây', async () => {
    const verifyAsync = vi.fn();
    const query = {
      select: vi.fn().mockReturnThis(), from: vi.fn().mockReturnThis(), leftJoin: vi.fn().mockReturnThis(),
      where: vi.fn().mockResolvedValue([{
        id: 'employee', isActive: true, tenantActive: true, sessionVersion: 2, sessionId: 'session', valid: true,
      }]),
    };
    const auth = new AuthService(query as never, { verifyAsync } as unknown as JwtService, {} as never, {} as never);
    const payload = { sub: 'employee', iat: 1234, exp: 5678 };
    verifyAsync.mockResolvedValueOnce(payload).mockResolvedValueOnce({ ...payload, sessionVersion: 1 })
      .mockResolvedValueOnce({ ...payload, sessionVersion: 2 });
    expect(await auth.verify('legacy', actor)).toBeNull();
    expect(await auth.verify('old', actor)).toBeNull();
    expect(await auth.verify('fresh', actor)).toMatchObject({ id: 'employee', sessionId: 'session' });
  });
});
