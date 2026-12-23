import { createHash, randomUUID } from 'node:crypto';
import {
  alias, and, asc, authSessions, count, eq, gt, isNull, loginAttempts, sql, tenants, users, type Database, type DbExecutor,
} from '@mestay/db';
import {
  SUPPORT_SESSION_MINUTES, subscriptionState,
  type AuthUser, type LoginInput, type LoginResponse, type supportSessionSchema,
} from '@mestay/shared';
import {
  BadRequestException, ConflictException, HttpException, HttpStatus, Inject, Injectable, NotFoundException, UnauthorizedException,
} from '@nestjs/common';
import type { z } from 'zod';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { AccessService } from '../common/access.service';
import { AuditService } from '../common/audit.service';
import { DB } from '../db/db.module';
import type { RequestUser } from '../common/request-user';

export interface JwtPayload {
  sub: string;
  sessionVersion?: number;
  jti?: string;
  iat: number;
  exp: number;
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const impersonator = alias(users, 'impersonator');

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
    private readonly audit: AuditService,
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
      with: { tenant: { with: { plan: { columns: { name: true } } } } },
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

    // Hai thiết bị đăng nhập trong cùng một giây vẫn có hai token độc lập.
    const accessToken = await this.jwt.signAsync({
      sub: user.id, sessionVersion: user.sessionVersion, jti: randomUUID(),
    });
    const { exp } = this.jwt.decode<JwtPayload>(accessToken);
    await this.db.transaction(async (tx) => {
      const [signedIn] = await tx
        .update(users)
        .set({ lastLoginAt: sql`now()`, failedLoginCount: 0, lockedUntil: null })
        .where(and(eq(users.id, user.id), eq(users.sessionVersion, user.sessionVersion),
          eq(users.isActive, true), isNull(users.deletedAt)))
        .returning({ id: users.id });
      if (!signedIn) throw new UnauthorizedException(INVALID);
      await tx.insert(authSessions).values({
        userId: user.id, tokenHash: hashToken(accessToken), expiresAt: new Date(exp * 1000), ...client,
      });
      await this.recordAttempt(email, client, user.id, true, tx);
    });
    return {
      accessToken,
      user: await this.toAuthUser(user),
    };
  }

  /** Kiểm tra token và tải lại người dùng (để khóa tài khoản có hiệu lực ngay). */
  async verify(token: string, client: ClientInfo): Promise<Omit<RequestUser, 'ip' | 'userAgent'> | null> {
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(token);
    } catch {
      return null;
    }
    if (!payload.exp || !payload.iat) return null;
    const tokenHash = hashToken(token);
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
        expiresOn: tenants.expiresOn,
        sessionId: authSessions.id,
        sessionExpiresAt: authSessions.expiresAt,
        impersonatorId: authSessions.impersonatorId,
        impersonatorName: impersonator.fullName,
        // Quản trị viên bị khóa hoặc xóa thì phiên hỗ trợ hết hiệu lực ngay.
        impersonatorValid: sql<boolean>`${impersonator.isActive} and ${impersonator.deletedAt} is null and ${impersonator.role} = 'super_admin'`,
        valid: sql<boolean>`${authSessions.revokedAt} is null and ${authSessions.expiresAt} > now()`,
        needsTouch: sql<boolean>`${authSessions.lastUsedAt} < now() - interval '15 seconds'`,
      })
      .from(users)
      .leftJoin(tenants, eq(tenants.id, users.tenantId))
      .leftJoin(authSessions, and(eq(authSessions.userId, users.id), eq(authSessions.tokenHash, tokenHash)))
      .leftJoin(impersonator, eq(impersonator.id, authSessions.impersonatorId))
      .where(and(eq(users.id, payload.sub), isNull(users.deletedAt)));
    if (!row || !row.isActive || row.tenantActive === false || (payload.sessionVersion ?? 0) !== row.sessionVersion) return null;
    // Token phát hành trước lần đổi mật khẩu gần nhất → hết hiệu lực.
    if (row.passwordChangedAt && payload.iat * 1000 < row.passwordChangedAt.getTime() - 1000) {
      return null;
    }
    if (row.impersonatorId && !row.impersonatorValid) return null;
    let sessionId = row.sessionId;
    if (!sessionId) {
      if (payload.jti) return null;
      sessionId = await this.registerLegacySession(payload, tokenHash, client);
      if (!sessionId) return null;
    } else if (!row.valid) {
      return null;
    } else if (row.needsTouch) {
      // Gộp các request liền nhau, kể cả khi mở nhiều tab.
      await this.db.update(authSessions).set({ lastUsedAt: sql`now()` }).where(and(
        eq(authSessions.id, sessionId), eq(authSessions.userId, row.id), isNull(authSessions.revokedAt),
        sql`${authSessions.lastUsedAt} < now() - interval '15 seconds'`,
      ));
    }
    return {
      sessionId, id: row.id, tenantId: row.tenantId, role: row.role,
      fullName: row.fullName, homePending: !!row.homePending,
      readOnly: subscriptionState({ expiresOn: row.expiresOn, isTrial: false }).status === 'read_only',
      impersonator: row.impersonatorId && row.sessionExpiresAt
        ? { id: row.impersonatorId, name: row.impersonatorName!, expiresAt: row.sessionExpiresAt.toISOString() }
        : undefined,
    };
  }

  /**
   * Quản trị hệ thống đăng nhập thay một tài khoản của khách hàng để hỗ trợ. Phiên ngắn hạn, ghi lý do,
   * hiện trong danh sách thiết bị của người dùng và mọi thao tác trong phiên ghi nhật ký kèm tên quản trị viên.
   */
  async startSupport(
    actor: RequestUser, tenantId: string, input: z.output<typeof supportSessionSchema>, client: ClientInfo,
  ): Promise<LoginResponse> {
    const target = await this.db.query.users.findFirst({
      where: and(
        eq(users.tenantId, tenantId), isNull(users.deletedAt), eq(users.isActive, true),
        input.userId ? eq(users.id, input.userId) : eq(users.role, 'owner'),
      ),
      orderBy: [asc(users.createdAt)],
      with: { tenant: { with: { plan: { columns: { name: true } } } } },
    });
    if (!target?.tenant) {
      throw new NotFoundException(input.userId ? 'Không tìm thấy tài khoản đang hoạt động trong khách hàng này' : 'Khách hàng chưa có chủ đầu tư đang hoạt động');
    }
    if (!target.tenant.isActive) throw new BadRequestException('Khách hàng đang tạm ngưng. Mở lại trước khi đăng nhập thay.');
    const accessToken = await this.jwt.signAsync(
      { sub: target.id, sessionVersion: target.sessionVersion, jti: randomUUID() },
      { expiresIn: SUPPORT_SESSION_MINUTES * 60 },
    );
    const expiresAt = new Date(this.jwt.decode<JwtPayload>(accessToken).exp * 1000);
    await this.db.transaction(async (tx) => {
      // Đồng bộ với khóa tài khoản hoặc thu hồi mọi phiên đang diễn ra cùng lúc.
      const [account] = await tx.select({ id: users.id }).from(users).where(and(
        eq(users.id, target.id), eq(users.sessionVersion, target.sessionVersion), eq(users.isActive, true), isNull(users.deletedAt),
      )).for('share');
      if (!account) throw new ConflictException('Tài khoản vừa thay đổi. Vui lòng thử lại.');
      const [session] = await tx.insert(authSessions).values({
        userId: target.id, tokenHash: hashToken(accessToken), expiresAt, ...client,
        impersonatorId: actor.id, supportReason: input.reason,
      }).returning({ id: authSessions.id });
      await this.audit.log(tx, { ...actor, tenantId }, {
        action: 'create', entityType: 'user', entityId: target.id,
        snapshot: { action: 'support_login', reason: input.reason, sessionId: session!.id, expiresAt: expiresAt.toISOString() },
      });
    });
    const user = await this.toAuthUser(target);
    return { accessToken, user: { ...user, impersonation: { by: actor.fullName, expiresAt: expiresAt.toISOString() } } };
  }

  /** JWT cấp trước khi có jti chỉ được đăng ký một lần, kể cả khi hai tab truy cập đồng thời. */
  private async registerLegacySession(payload: JwtPayload, tokenHash: string, client: ClientInfo) {
    return this.db.transaction(async (tx) => {
      // Đồng bộ với thao tác thu hồi tất cả trên cùng tài khoản.
      const [account] = await tx.select({ id: users.id }).from(users).where(and(
        eq(users.id, payload.sub), eq(users.sessionVersion, payload.sessionVersion ?? 0),
        eq(users.isActive, true), isNull(users.deletedAt),
      )).for('share');
      if (!account) return null;
      await tx.insert(authSessions).values({
        userId: account.id, tokenHash, createdAt: new Date(payload.iat * 1000),
        expiresAt: new Date(payload.exp * 1000), ...client,
      }).onConflictDoNothing({ target: authSessions.tokenHash });
      const [session] = await tx.select({ id: authSessions.id }).from(authSessions).where(and(
        eq(authSessions.userId, account.id), eq(authSessions.tokenHash, tokenHash),
        isNull(authSessions.revokedAt), gt(authSessions.expiresAt, sql`now()`),
      ));
      return session?.id ?? null;
    });
  }

  async logout(user: RequestUser) {
    if (!user.sessionId) throw new UnauthorizedException();
    const sessionId = user.sessionId;
    await this.db.transaction(async (tx) => {
      const [session] = await tx.update(authSessions).set({ revokedAt: sql`now()` }).where(and(
        eq(authSessions.id, sessionId), eq(authSessions.userId, user.id), isNull(authSessions.revokedAt),
      )).returning({ id: authSessions.id });
      if (session) await this.audit.log(tx, user, {
        action: 'update', entityType: 'user', entityId: user.id, snapshot: { action: 'logout' },
      });
    });
  }

  async me(current: RequestUser): Promise<AuthUser> {
    const user = await this.db.query.users.findFirst({
      where: and(eq(users.id, current.id), isNull(users.deletedAt), eq(users.isActive, true)),
      with: { tenant: { with: { plan: { columns: { name: true } } } } },
    });
    if (!user) throw new UnauthorizedException();
    const authUser = await this.toAuthUser(user);
    const support = current.impersonator;
    return support ? { ...authUser, impersonation: { by: support.name, expiresAt: support.expiresAt } } : authUser;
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

  private async recordAttempt(
    email: string, client: ClientInfo, userId: string | null, success: boolean, db: Database | DbExecutor = this.db,
  ) {
    await db.insert(loginAttempts).values({
      email: email.slice(0, 255),
      ...client,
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
    tenant: {
      name: string; homePending: boolean; logoId: string | null; expiresOn: string | null; isTrial: boolean; plan: { name: string };
    } | null;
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
      subscription: user.tenant
        ? { planName: user.tenant.plan.name, expiresOn: user.tenant.expiresOn, isTrial: user.tenant.isTrial }
        : null,
      impersonation: null,
    };
  }
}
