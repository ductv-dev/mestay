import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Role } from '@mestay/shared';
import { asTenantUser, type RequestUser } from './request-user';

export const IS_PUBLIC = 'isPublic';
export const DURING_HOME_SETUP = 'duringHomeSetup';
export const DuringHomeSetup = () => SetMetadata(DURING_HOME_SETUP, true);
/** Bỏ qua kiểm tra đăng nhập. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ROLES_KEY = 'roles';
/** Chỉ cho phép các vai trò được liệt kê. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

function getUser(ctx: ExecutionContext): RequestUser {
  return ctx.switchToHttp().getRequest<{ user: RequestUser }>().user;
}

/** Người dùng đang đăng nhập. */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) =>
  getUser(ctx),
);

/** Người dùng đang đăng nhập và bắt buộc thuộc một khách hàng (tenant). */
export const TenantUserParam = createParamDecorator((_: unknown, ctx: ExecutionContext) =>
  asTenantUser(getUser(ctx)),
);
