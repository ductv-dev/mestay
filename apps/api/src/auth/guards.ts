import { isIP } from 'node:net';
import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Role } from '@mestay/shared';
import type { Request } from 'express';
import { DURING_HOME_SETUP, IS_PUBLIC, READ_ONLY_ALLOWED, ROLES_KEY, type ReadOnlyRule } from '../common/decorators';
import type { RequestUser } from '../common/request-user';
import { AuthService, type ClientInfo } from './auth.service';

/**
 * IP thật của client và trình duyệt.
 * Production đi qua Cloudflare → Railway: req.ip lúc đó là IP của Cloudflare, nên ưu tiên
 * header CF-Connecting-IP. Đây là thông tin tham khảo khi xem lịch sử đăng nhập.
 */
export function clientInfo(req: Request): ClientInfo {
  const ua = req.headers['user-agent'];
  const cf = req.headers['cf-connecting-ip'];
  const ip = (typeof cf === 'string' && isIP(cf) ? cf : req.ip) ?? null;
  return { ip, userAgent: typeof ua === 'string' ? ua.slice(0, 500) : null };
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (isPublic) return true;

    const req = ctx.switchToHttp().getRequest<Request & { user?: RequestUser }>();
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    if (!token) throw new UnauthorizedException('Vui lòng đăng nhập');
    const client = clientInfo(req);
    const user = await this.auth.verify(token, client);
    if (!user) throw new UnauthorizedException('Phiên đăng nhập đã hết hạn');
    if (user.homePending && !this.reflector.getAllAndOverride(DURING_HOME_SETUP, [ctx.getHandler(), ctx.getClass()])) {
      throw new ForbiddenException('Chủ Home cần hoàn tất thông tin trước khi sử dụng');
    }
    if (user.readOnly && blockedWhenReadOnly(req, this.reflector.getAllAndOverride<ReadOnlyRule>(READ_ONLY_ALLOWED, [ctx.getHandler(), ctx.getClass()]))) {
      throw new ForbiddenException(READ_ONLY_MESSAGE);
    }
    req.user = { ...user, ...client };
    return true;
  }
}

export const READ_ONLY_MESSAGE = 'Gói dịch vụ đã hết hạn. Bạn vẫn xem được dữ liệu nhưng không thêm hay sửa được. Liên hệ MeStay để gia hạn.';

/** Gói hết hạn: chặn mọi thao tác ghi, trừ các route đánh dấu AllowWhenReadOnly (đăng xuất, khóa nhân viên…). */
export function blockedWhenReadOnly(req: { method: string; body?: unknown }, rule: ReadOnlyRule | undefined) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return false;
  if (rule === true) return false;
  return !rule?.(req);
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!roles?.length) return true;
    const user = ctx.switchToHttp().getRequest<{ user?: RequestUser }>().user;
    if (!user || !roles.includes(user.role)) {
      throw new ForbiddenException('Bạn không có quyền thực hiện thao tác này');
    }
    return true;
  }
}
