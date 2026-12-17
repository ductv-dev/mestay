import { eq, sql, tenants, users, type Database } from '@mestay/db';
import type { AuthUser, LoginInput, LoginResponse } from '@mestay/shared';
import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { DB } from '../db/db.module';
import type { RequestUser } from '../common/request-user';

export interface JwtPayload {
  sub: string;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly jwt: JwtService,
  ) {}

  async login(input: LoginInput): Promise<LoginResponse> {
    const user = await this.db.query.users.findFirst({
      where: sql`lower(${users.email}) = ${input.email}`,
      with: { tenant: true },
    });
    // So sánh mật khẩu kể cả khi không có user để tránh lộ thông tin qua thời gian phản hồi.
    const ok = await bcrypt.compare(
      input.password,
      user?.passwordHash ?? '$2b$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv',
    );
    if (!user || !ok || !user.isActive || (user.tenant && !user.tenant.isActive)) {
      throw new UnauthorizedException('Email hoặc mật khẩu không đúng');
    }
    await this.db.update(users).set({ lastLoginAt: sql`now()` }).where(eq(users.id, user.id));
    const payload: JwtPayload = { sub: user.id };
    return {
      accessToken: await this.jwt.signAsync(payload),
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        tenantId: user.tenantId,
        tenantName: user.tenant?.name ?? null,
      },
    };
  }

  /** Kiểm tra token và tải lại người dùng (để khóa tài khoản có hiệu lực ngay). */
  async verify(token: string): Promise<RequestUser | null> {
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
        isActive: users.isActive,
        tenantActive: tenants.isActive,
      })
      .from(users)
      .leftJoin(tenants, eq(tenants.id, users.tenantId))
      .where(eq(users.id, payload.sub));
    if (!row || !row.isActive || row.tenantActive === false) return null;
    return { id: row.id, tenantId: row.tenantId, role: row.role };
  }

  async me(userId: string): Promise<AuthUser> {
    const user = await this.db.query.users.findFirst({
      where: eq(users.id, userId),
      with: { tenant: true },
    });
    if (!user) throw new UnauthorizedException();
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      tenantId: user.tenantId,
      tenantName: user.tenant?.name ?? null,
    };
  }
}
