import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { AuthController } from '../auth/auth.controller';
import type { AuthService } from '../auth/auth.service';
import { JwtAuthGuard, READ_ONLY_MESSAGE } from '../auth/guards';
import { IS_PUBLIC, ROLES_KEY } from '../common/decorators';
import type { Env } from '../config/env';
import { exceedsLimit, PlanLimits } from '../common/plan-limits.service';
import type { TenantUser } from '../common/request-user';
import { BookingsController } from '../bookings/bookings.controller';
import { HomeController } from '../home/home.controller';
import { UsersController } from '../users/users.controller';
import { AdminController } from './admin.controller';
import { OverviewController } from './overview.controller';
import { affectsLanding, LANDING_REBUILD_DELAY_MS, LandingPublisher } from './landing-publisher.service';
import { PlansController, PublicPlansController } from './plans.controller';
import { normalized } from './plans.service';

const owner: TenantUser = { id: 'owner', tenantId: 'tenant', role: 'owner', fullName: 'Chủ', ip: null, userAgent: null };

/** Giao dịch giả: dòng gói trả về ở `.for()`, mỗi lần đếm mức dùng lấy một giá trị trong `counts`. */
function fakeTx(max: number | null, counts: number[]) {
  const tx = {
    select: vi.fn().mockReturnThis(), from: vi.fn().mockReturnThis(), innerJoin: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(), for: vi.fn().mockResolvedValue([{ name: 'Basic', max }]),
    execute: vi.fn(),
  };
  for (const rooms of counts) tx.execute.mockResolvedValueOnce([{ properties: 0, rooms, users: 0 }]);
  return tx;
}

describe('Giới hạn của gói', () => {
  it('chỉ chặn khi thao tác làm mức dùng tăng quá giới hạn', () => {
    expect(exceedsLimit(10, 9, 10)).toBe(false);
    expect(exceedsLimit(10, 10, 11)).toBe(true);
    // Đã vượt sau khi hạ gói: sửa không làm tăng thì vẫn được, thêm nữa thì bị chặn.
    expect(exceedsLimit(10, 12, 12)).toBe(false);
    expect(exceedsLimit(10, 12, 13)).toBe(true);
    expect(exceedsLimit(null, 500, 501)).toBe(false);
  });

  it('khóa dòng tenant, đếm trước và sau khi ghi, báo lỗi bằng tên gói', async () => {
    const limits = new PlanLimits({} as never);
    const write = vi.fn().mockResolvedValue('room');
    const ok = fakeTx(10, [9, 10]);
    await expect(limits.within(ok as never, 'tenant', 'rooms', write)).resolves.toBe('room');
    expect(ok.for).toHaveBeenCalledWith('no key update', expect.anything());

    const over = fakeTx(10, [10, 11]);
    const error = await limits.within(over as never, 'tenant', 'rooms', write).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ForbiddenException);
    expect((error as Error).message).toBe('Gói Basic cho phép tối đa 10 phòng đang bán. Liên hệ MeStay để nâng gói.');
  });

  it('gói không giới hạn thì không đếm', async () => {
    const tx = fakeTx(null, []);
    const write = vi.fn().mockResolvedValue(1);
    await new PlanLimits({} as never).within(tx as never, 'tenant', 'users', write);
    expect(write).toHaveBeenCalledOnce();
    expect(tx.execute).not.toHaveBeenCalled();
  });
});

describe('Gói hết hạn chỉ xem', () => {
  const guard = new JwtAuthGuard(new Reflector(), {
    verify: vi.fn().mockResolvedValue({ ...owner, readOnly: true }),
  } as unknown as AuthService);
  const route = (controller: unknown, handler: unknown, method: string, body?: unknown) => guard.canActivate({
    getClass: () => controller, getHandler: () => handler,
    switchToHttp: () => ({ getRequest: () => ({ method, body, headers: { authorization: 'Bearer token' } }) }),
  } as ExecutionContext);

  it('vẫn xem được dữ liệu nhưng không thêm, sửa được', async () => {
    await expect(route(BookingsController, BookingsController.prototype.list, 'GET')).resolves.toBe(true);
    await expect(route(HomeController, HomeController.prototype.subscription, 'GET')).resolves.toBe(true);
    await expect(route(BookingsController, BookingsController.prototype.create, 'POST')).rejects.toThrow(READ_ONLY_MESSAGE);
    await expect(route(HomeController, HomeController.prototype.save, 'PUT')).rejects.toThrow(ForbiddenException);
  });

  it('vẫn đăng xuất, thu hồi phiên và khóa được nhân viên đã nghỉ, nhưng không mở khóa', async () => {
    await expect(route(AuthController, AuthController.prototype.logout, 'POST')).resolves.toBe(true);
    await expect(route(UsersController, UsersController.prototype.endSessions, 'POST')).resolves.toBe(true);
    await expect(route(UsersController, UsersController.prototype.setActive, 'PATCH', { isActive: false })).resolves.toBe(true);
    await expect(route(UsersController, UsersController.prototype.setActive, 'PATCH', { isActive: true })).rejects.toThrow(ForbiddenException);
    await expect(route(UsersController, UsersController.prototype.create, 'POST')).rejects.toThrow(ForbiddenException);
  });
});

describe('Quản trị gói', () => {
  it('chỉ quản trị hệ thống quản lý gói và khách hàng', () => {
    expect(Reflect.getMetadata(ROLES_KEY, PlansController)).toEqual(['super_admin']);
    expect(Reflect.getMetadata(ROLES_KEY, AdminController)).toEqual(['super_admin']);
    expect(Reflect.getMetadata(ROLES_KEY, OverviewController)).toEqual(['super_admin']);
  });

  it('chỉ gói đang hiện trên landing mới là gói đề xuất', () => {
    const plan = { name: 'Plus', description: null, priceMonthly: 699_000, priceYearlyMonthly: 559_000, maxProperties: 3, maxRooms: 40, maxUsers: 10 };
    expect(normalized({ ...plan, isActive: true, showOnLanding: true, isFeatured: true }).isFeatured).toBe(true);
    expect(normalized({ ...plan, isActive: true, showOnLanding: false, isFeatured: true }).isFeatured).toBe(false);
    expect(normalized({ ...plan, isActive: false, showOnLanding: true, isFeatured: true }).isFeatured).toBe(false);
  });
});

describe('Gói trên landing', () => {
  const shown = { isActive: true, showOnLanding: true };
  const hidden = { isActive: true, showOnLanding: false };
  const stopped = { isActive: false, showOnLanding: true };

  it('chỉ build lại landing khi gói đang hiện hoặc sắp hiện thay đổi', () => {
    expect(affectsLanding(null, shown, true)).toBe(true);
    expect(affectsLanding(null, hidden, true)).toBe(false);
    expect(affectsLanding(shown, shown, true)).toBe(true);
    // Ẩn đi hoặc ngừng bán cũng phải gỡ khỏi landing.
    expect(affectsLanding(shown, hidden, true)).toBe(true);
    expect(affectsLanding(shown, stopped, true)).toBe(true);
    expect(affectsLanding(hidden, hidden, true)).toBe(false);
    expect(affectsLanding(stopped, stopped, true)).toBe(false);
    expect(affectsLanding(shown, shown, false)).toBe(false);
  });

  it('gộp nhiều lần lưu liền nhau thành một lần gọi deploy hook', async () => {
    vi.useFakeTimers();
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 200 }));
    try {
      const publisher = new LandingPublisher({ LANDING_DEPLOY_HOOK_URL: 'https://hook.example/build' } as Env);
      publisher.schedule();
      await vi.advanceTimersByTimeAsync(LANDING_REBUILD_DELAY_MS - 1);
      publisher.schedule();
      await vi.advanceTimersByTimeAsync(LANDING_REBUILD_DELAY_MS - 1);
      expect(fetch).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(fetch).toHaveBeenCalledOnce();
      expect(fetch).toHaveBeenCalledWith('https://hook.example/build', expect.objectContaining({ method: 'POST' }));

      // Chưa cấu hình deploy hook thì không gọi gì.
      new LandingPublisher({} as Env).schedule();
      await vi.advanceTimersByTimeAsync(LANDING_REBUILD_DELAY_MS);
      expect(fetch).toHaveBeenCalledOnce();
    } finally {
      fetch.mockRestore();
      vi.useRealTimers();
    }
  });

  it('bảng giá công khai không cần đăng nhập, trạng thái build chỉ dành cho quản trị hệ thống', () => {
    expect(Reflect.getMetadata(IS_PUBLIC, PublicPlansController.prototype.list)).toBe(true);
    expect(Reflect.getMetadata(ROLES_KEY, PublicPlansController)).toBeUndefined();
    expect(Reflect.getMetadata(IS_PUBLIC, PlansController.prototype.landingStatus)).toBeUndefined();
  });
});
