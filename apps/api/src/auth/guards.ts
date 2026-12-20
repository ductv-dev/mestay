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
import { DURING_HOME_SETUP, IS_PUBLIC, ROLES_KEY } from '../common/decorators';
import type { RequestUser } from '../common/request-user';
import { AuthService, type ClientInfo } from './auth.service';

/**
 * IP thật của client và trình duyệt.
 * Production đi qua Cloudflare → Railway: req.ip lúc đó là IP của Cloudflare, nên ưu tiên
 * header CF-Connecting-IP. Header này giả được nếu gọi thẳng domain Railway, nhưng chỉ ảnh hưởng
 * giới hạn theo IP; khóa theo tài khoản vẫn có hiệu lực.
 */
export function clientInfo(req: Request): ClientInfo {
  const ua = req.headers['user-agent'];
  const cf = req.headers['cf-connecting-ip'];
  const ip = (typeof cf === 'string' && isIp(cf) ? cf : req.ip) ?? null;
  return { ip, userAgent: typeof ua === 'string' ? ua : null };
}

function isIp(v: string) {
  return /^[0-9a-fA-F:.]{3,45}$/.test(v);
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
    const user = await this.auth.verify(token);
    if (!user) throw new UnauthorizedException('Phiên đăng nhập đã hết hạn');
    if (user.homePending && !this.reflector.getAllAndOverride(DURING_HOME_SETUP, [ctx.getHandler(), ctx.getClass()])) {
      throw new ForbiddenException('Chủ Home cần hoàn tất thông tin trước khi sử dụng');
    }
    req.user = { ...user, ...clientInfo(req) };
    return true;
  }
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
