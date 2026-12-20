import { and, count, eq, gt, isNull, loginAttempts, sql, tenants, users, type Database } from '@mestay/db';
import type { AuthUser, LoginInput, LoginResponse } from '@mestay/shared';
import { HttpException, HttpStatus, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { AccessService } from '../common/access.service';
import { DB } from '../db/db.module';
import type { RequestUser } from '../common/request-user';

export interface JwtPayload {
  sub: string;
  sessionVersion?: number;
  iat?: number;
}

/** Sai mật khẩu liên tiếp bao nhiêu lần thì khóa tài khoản, khóa trong bao lâu. */
export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;
/** Một IP sai quá số lần này trong cửa sổ thời gian thì chặn tạm (chống dò mật khẩu nhiều tài khoản). */
export const MAX_FAILED_PER_IP = 20;
export const IP_WINDOW_MINUTES = 15;

const INVALID = 'Email hoặc mật khẩu không đúng';
const DUMMY_HASH = '$2b$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv';

export interface ClientInfo {
  ip: string | null;
  userAgent: string | null;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly jwt: JwtService,
    private readonly access: AccessService,
  ) {}

  async login(input: LoginInput, client: ClientInfo): Promise<LoginResponse> {
    const email = input.email.trim().toLowerCase();
    if (client.ip && (await this.failedFromIp(client.ip)) >= MAX_FAILED_PER_IP) {
      throw new HttpException(
        'Đăng nhập sai quá nhiều lần, vui lòng thử lại sau ít phút',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const user = await this.db.query.users.findFirst({
      where: and(sql`lower(${users.email}) = ${email}`, isNull(users.deletedAt)),
      with: { tenant: true },
    });
    // So sánh mật khẩu kể cả khi không có user để tránh lộ thông tin qua thời gian phản hồi.
    const ok = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);

    if (user?.lockedUntil && user.lockedUntil > new Date()) {
      await this.recordAttempt(email, client, user.id, false);
      const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000);
      throw new HttpException(
        `Tài khoản tạm khóa do nhập sai mật khẩu nhiều lần. Thử lại sau ${minutes} phút.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (!user || !ok || !user.isActive || (user.tenant && !user.tenant.isActive)) {
      await this.recordAttempt(email, client, user?.id ?? null, false);
      if (user && !ok) {
        const failed = user.failedLoginCount + 1;
        await this.db
          .update(users)
          .set({
            failedLoginCount: failed,
            lockedUntil:
              failed >= MAX_FAILED_LOGINS ? sql`now() + make_interval(mins => ${LOCK_MINUTES})` : undefined,
          })
          .where(and(eq(users.id, user.id), eq(users.sessionVersion, user.sessionVersion), isNull(users.deletedAt)));
      }
      throw new UnauthorizedException(INVALID);
    }

    const [signedIn] = await this.db
      .update(users)
      .set({ lastLoginAt: sql`now()`, failedLoginCount: 0, lockedUntil: null })
      .where(and(eq(users.id, user.id), eq(users.sessionVersion, user.sessionVersion),
        eq(users.isActive, true), isNull(users.deletedAt)))
      .returning({ id: users.id });
    if (!signedIn) throw new UnauthorizedException(INVALID);
    await this.recordAttempt(email, client, user.id, true);
    const payload: JwtPayload = { sub: user.id, sessionVersion: user.sessionVersion };
    return {
      accessToken: await this.jwt.signAsync(payload),
      user: await this.toAuthUser(user),
    };
  }

  /** Kiểm tra token và tải lại người dùng (để khóa tài khoản có hiệu lực ngay). */
  async verify(token: string): Promise<Omit<RequestUser, 'ip' | 'userAgent'> | null> {
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(token);
    } catch {
      return null;
    }
    const [row] = await this.db
      .select({
        id: users.id,
        tenantId: users.tenantId,
        role: users.role,
        fullName: users.fullName,
        isActive: users.isActive,
        sessionVersion: users.sessionVersion,
        passwordChangedAt: users.passwordChangedAt,
        tenantActive: tenants.isActive,
        homePending: tenants.homePending,
      })
      .from(users)
      .leftJoin(tenants, eq(tenants.id, users.tenantId))
      .where(and(eq(users.id, payload.sub), isNull(users.deletedAt)));
    if (!row || !row.isActive || row.tenantActive === false || (payload.sessionVersion ?? 0) !== row.sessionVersion) return null;
    // Token phát hành trước lần đổi mật khẩu gần nhất → hết hiệu lực.
    if (row.passwordChangedAt && payload.iat && payload.iat * 1000 < row.passwordChangedAt.getTime() - 1000) {
      return null;
    }
    return { id: row.id, tenantId: row.tenantId, role: row.role, fullName: row.fullName, homePending: !!row.homePending };
  }

  async me(userId: string): Promise<AuthUser> {
    const user = await this.db.query.users.findFirst({
      where: and(eq(users.id, userId), isNull(users.deletedAt), eq(users.isActive, true)),
      with: { tenant: true },
    });
    if (!user) throw new UnauthorizedException();
    return this.toAuthUser(user);
  }

  private async failedFromIp(ip: string): Promise<number> {
    const [row] = await this.db
      .select({ value: count() })
      .from(loginAttempts)
      .where(
        and(
          eq(loginAttempts.ip, ip),
          eq(loginAttempts.success, false),
          gt(loginAttempts.createdAt, sql`now() - make_interval(mins => ${IP_WINDOW_MINUTES})`),
        ),
      );
    return row?.value ?? 0;
  }

  private async recordAttempt(email: string, client: ClientInfo, userId: string | null, success: boolean) {
    await this.db.insert(loginAttempts).values({
      email: email.slice(0, 255),
      ip: client.ip,
      userId,
      success,
    });
  }

  private async toAuthUser(user: {
    id: string;
    email: string;
    fullName: string;
    role: AuthUser['role'];
    tenantId: string | null;
    tenant: { name: string; homePending: boolean; logoId: string | null } | null;
  }): Promise<AuthUser> {
    const grants = user.tenantId
      ? await this.access.grants({ id: user.id, tenantId: user.tenantId, role: user.role })
      : null;
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      tenantId: user.tenantId,
      tenantName: user.tenant?.name ?? null,
      homePending: !!user.tenant?.homePending,
      logoId: user.tenant?.logoId ?? null,
      propertyAccess: grants ? Object.fromEntries([...grants].sort()) : null,
    };
  }
}
