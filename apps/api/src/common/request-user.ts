import { ForbiddenException } from '@nestjs/common';
import type { Role } from '@mestay/shared';

export interface RequestUser {
  sessionId?: string;
  homePending?: boolean;
  /** Gói đã hết hạn quá thời gian ân hạn: chỉ xem được dữ liệu. */
  readOnly?: boolean;
  /** Quản trị viên MeStay đang đăng nhập thay để hỗ trợ (phiên hỗ trợ). */
  impersonator?: { id: string; name: string; expiresAt: string };
  id: string;
  tenantId: string | null;
  role: Role;
  fullName: string;
  /** IP và trình duyệt của request, ghi vào nhật ký. */
  ip: string | null;
  userAgent: string | null;
}

/** Người dùng thuộc một khách hàng (tenant). super_admin không thuộc tenant nào. */
export interface TenantUser extends RequestUser {
  tenantId: string;
}

export function asTenantUser(user: RequestUser): TenantUser {
  if (!user.tenantId) {
    throw new ForbiddenException('Tài khoản quản trị hệ thống không thuộc khách hàng nào');
  }
  return user as TenantUser;
}
