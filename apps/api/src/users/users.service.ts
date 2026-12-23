import {
  alias,
  and,
  asc,
  authSessions,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  loginAttempts,
  lt,
  properties,
  sql,
  tenants,
  userPropertyAccess,
  users,
  type Database,
  type DbExecutor,
} from '@mestay/db';
import type {
  AdminUserDirectory, AdminUserUpdate, LoginHistory, LoginHistoryQuery, RevokeSessionsInput,
  UserSession, UserSummary, userInputSchema,
} from '@mestay/shared';
import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import type { z } from 'zod';
import { AuditService, diffRecords } from '../common/audit.service';
import { PlanLimits } from '../common/plan-limits.service';
import { rethrowPgError } from '../common/pg-errors';
import type { RequestUser, TenantUser } from '../common/request-user';
import { DB } from '../db/db.module';

function userTarget(user: TenantUser, id: string) {
  return and(eq(users.id, id), eq(users.tenantId, user.tenantId), isNull(users.deletedAt));
}

const nextSessionVersion = sql`${users.sessionVersion} + 1`;
const recentActivity = sql<boolean>`${authSessions.lastUsedAt} >= now() - interval '2 minutes'`;
/** Quản trị viên MeStay đăng nhập thay (phiên hỗ trợ). */
const supporter = alias(users, 'supporter');
const liveSession = and(isNull(authSessions.revokedAt), gt(authSessions.expiresAt, sql`now()`));
const historyPageSize = 20;

async function revokeSessions(tx: DbExecutor, id: string) {
  await tx.update(authSessions).set({ revokedAt: new Date() })
    .where(and(eq(authSessions.userId, id), isNull(authSessions.revokedAt)));
}

@Injectable()
export class UsersService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly limits: PlanLimits,
  ) {}

  async adminScope(actor: RequestUser, tenantId: string): Promise<TenantUser> {
    if (actor.role !== 'super_admin' || actor.tenantId !== null) throw new ForbiddenException();
    const [tenant] = await this.db.select({ id: tenants.id }).from(tenants).where(eq(tenants.id, tenantId));
    if (!tenant) throw new NotFoundException('Không tìm thấy khách hàng');
    return { ...actor, tenantId };
  }

  async directory(user: TenantUser): Promise<AdminUserDirectory> {
    const [accounts, buildings] = await Promise.all([
      this.list(user),
      this.db.select({ id: properties.id, name: properties.name }).from(properties)
        .where(and(eq(properties.tenantId, user.tenantId), isNull(properties.deletedAt))).orderBy(asc(properties.name)),
    ]);
    return { users: accounts, properties: buildings };
  }

  async list(user: TenantUser): Promise<UserSummary[]> {
    const rows = await this.db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        isActive: users.isActive,
        lastLoginAt: users.lastLoginAt,
        lastActiveAt: sql`(select max(${authSessions.lastUsedAt}) from ${authSessions}
          where ${authSessions.userId} = ${users.id})`.mapWith(authSessions.lastUsedAt),
        online: sql<boolean>`${users.isActive} and ${tenants.isActive} and exists (
          select 1 from ${authSessions} where ${authSessions.userId} = ${users.id}
          and ${liveSession} and ${recentActivity})`,
        lockedUntil: users.lockedUntil,
        propertyIds: sql<string[]>`coalesce(array_agg(${userPropertyAccess.propertyId}) filter (where ${userPropertyAccess.access} = 'edit'), '{}')`,
        viewPropertyIds: sql<string[]>`coalesce(array_agg(${userPropertyAccess.propertyId}) filter (where ${userPropertyAccess.access} = 'view'), '{}')`,
      })
      .from(users)
      .innerJoin(tenants, eq(tenants.id, users.tenantId))
      .leftJoin(userPropertyAccess, and(
        eq(userPropertyAccess.userId, users.id),
        eq(userPropertyAccess.tenantId, user.tenantId),
      ))
      .where(and(eq(users.tenantId, user.tenantId), isNull(users.deletedAt)))
      .groupBy(users.id, tenants.id)
      .orderBy(asc(users.fullName));
    return rows.map((row) => ({
      ...row,
      lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
      lastActiveAt: row.lastActiveAt?.toISOString() ?? null,
      lockedUntil: row.lockedUntil?.toISOString() ?? null,
    }));
  }

  private async sessionTarget(user: TenantUser, id: string) {
    const [account] = await this.db.select({
      id: users.id, enabled: sql<boolean>`${users.isActive} and ${tenants.isActive}`,
    }).from(users).innerJoin(tenants, eq(tenants.id, users.tenantId)).where(userTarget(user, id));
    if (!account) throw new NotFoundException('Không tìm thấy người dùng');
    return account;
  }

  async sessions(user: TenantUser, id: string): Promise<UserSession[]> {
    const account = await this.sessionTarget(user, id);
    const rows = await this.db.select({
      id: authSessions.id, ip: authSessions.ip, userAgent: authSessions.userAgent,
      online: recentActivity, createdAt: authSessions.createdAt, lastUsedAt: authSessions.lastUsedAt,
      expiresAt: authSessions.expiresAt, supportBy: supporter.fullName,
    }).from(authSessions)
      .leftJoin(supporter, eq(supporter.id, authSessions.impersonatorId))
      .where(and(eq(authSessions.userId, account.id), liveSession))
      .orderBy(desc(authSessions.lastUsedAt));
    return rows.map((row) => ({
      ...row, current: row.id === user.sessionId, online: account.enabled && row.online,
      createdAt: row.createdAt.toISOString(), lastUsedAt: row.lastUsedAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
    }));
  }

  async loginHistory(user: TenantUser, id: string, query: LoginHistoryQuery): Promise<LoginHistory> {
    const account = await this.sessionTarget(user, id);
    // Email có thể được dùng lại sau khi xóa tài khoản. Chỉ tra theo ID đã kiểm tra trong Home.
    const rows = await this.db.select({
      id: loginAttempts.id, success: loginAttempts.success, ip: loginAttempts.ip,
      userAgent: loginAttempts.userAgent, createdAt: loginAttempts.createdAt,
    }).from(loginAttempts).where(and(eq(loginAttempts.userId, account.id),
      query.before ? lt(loginAttempts.id, query.before) : undefined,
    )).orderBy(desc(loginAttempts.id)).limit(historyPageSize + 1);
    const attempts = rows.slice(0, historyPageSize).map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
    return { attempts, nextBefore: rows.length > historyPageSize ? attempts.at(-1)!.id : null };
  }

  async endSessions(user: TenantUser, id: string, input: RevokeSessionsInput) {
    await this.db.transaction(async (tx) => {
      const target = userTarget(user, id);
      const [account] = await tx.select({ id: users.id }).from(users).where(target).for('update');
      if (!account) throw new NotFoundException('Không tìm thấy người dùng');
      if ('all' in input) {
        // Bao gồm cả JWT cũ chưa truy cập lại để đăng ký phiên.
        await tx.update(users).set({ sessionVersion: nextSessionVersion }).where(target);
        await revokeSessions(tx, account.id);
      } else {
        const [session] = await tx.update(authSessions).set({ revokedAt: sql`now()` }).where(and(
          eq(authSessions.userId, account.id), eq(authSessions.id, input.sessionId), liveSession,
        )).returning({ id: authSessions.id });
        if (!session) throw new NotFoundException('Phiên đăng nhập không còn hiệu lực');
      }
      await this.audit.log(tx, user, {
        action: 'update', entityType: 'user', entityId: account.id,
        snapshot: { action: 'all' in input ? 'revokeAllSessions' : 'revokeSession' },
      });
    });
  }

  private async assignProperties(
    tx: DbExecutor,
    tenantId: string,
    userId: string,
    editIds: string[],
    viewIds: string[],
  ) {
    const allIds = [...editIds, ...viewIds];
    if (!allIds.length) {
      throw new BadRequestException('Quản lý / lễ tân cần được gán ít nhất một tòa');
    }
    const owned = await tx
      .select({ id: properties.id })
      .from(properties)
      .where(and(eq(properties.tenantId, tenantId), isNull(properties.deletedAt), inArray(properties.id, allIds))).for('share');
    if (owned.length !== allIds.length) {
      throw new BadRequestException('Có tòa không thuộc khách hàng này');
    }
    await tx.insert(userPropertyAccess).values([
      ...editIds.map((propertyId) => ({ userId, tenantId, propertyId, access: 'edit' as const })),
      ...viewIds.map((propertyId) => ({ userId, tenantId, propertyId, access: 'view' as const })),
    ]);
  }

  async create(user: TenantUser, input: z.output<typeof userInputSchema>): Promise<UserSummary> {
    const editIds = input.role === 'owner' ? [] : input.propertyIds;
    const viewIds = input.role === 'owner' ? [] : input.viewPropertyIds.filter((id) => !editIds.includes(id));
    const passwordHash = await bcrypt.hash(input.password, 10);
    try {
      const id = await this.db.transaction((tx) => this.limits.within(tx, user.tenantId, 'users', async () => {
        const [created] = await tx
          .insert(users)
          .values({
            tenantId: user.tenantId,
            email: input.email,
            fullName: input.fullName,
            role: input.role,
            passwordHash,
          })
          .returning({ id: users.id });
        if (input.role !== 'owner') {
          await this.assignProperties(tx, user.tenantId, created!.id, editIds, viewIds);
        }
        await this.audit.log(tx, user, {
          action: 'create',
          entityType: 'user',
          entityId: created!.id,
          snapshot: { email: input.email, fullName: input.fullName, role: input.role, editIds, viewIds },
        });
        return created!.id;
      }));
      const result = (await this.list(user)).find((u) => u.id === id);
      return result!;
    } catch (e) {
      rethrowPgError(e, { unique: 'Email đã được sử dụng' });
    }
  }

  async update(user: TenantUser, id: string, input: AdminUserUpdate) {
    const target = userTarget(user, id);
    const grants = and(eq(userPropertyAccess.userId, id), eq(userPropertyAccess.tenantId, user.tenantId));
    try {
      await this.db.transaction(async (tx) => {
        // Khóa dòng nhân viên trước khi đọc quyền để hai lần phân tòa không xen kẽ.
        const [employee] = await tx
          .select({ fullName: users.fullName, email: users.email, role: users.role })
          .from(users)
          .where(target)
          .for('update');
        if (!employee) throw new NotFoundException('Không tìm thấy nhân viên');
        if (id === user.id || (user.role !== 'super_admin' && (employee.role === 'owner' || input.role === 'owner'))) {
          throw new BadRequestException('Không thể sửa tài khoản chủ đầu tư tại đây');
        }
        const current = await tx
          .select({ propertyId: userPropertyAccess.propertyId, access: userPropertyAccess.access })
          .from(userPropertyAccess)
          .where(grants)
          .orderBy(asc(userPropertyAccess.propertyId));
        const before = {
          ...employee,
          propertyIds: current.filter((g) => g.access === 'edit').map((g) => g.propertyId),
          viewPropertyIds: current.filter((g) => g.access === 'view').map((g) => g.propertyId),
        };
        const changes = diffRecords(before, input);
        if (!changes) return;
        const { email, fullName, role, propertyIds, viewPropertyIds } = input;
        const revoke = !!changes.email || !!changes.role;
        await tx.update(users).set({ fullName, email, role, sessionVersion: revoke ? nextSessionVersion : undefined }).where(target);
        if (revoke) await revokeSessions(tx, id);
        if (changes.propertyIds || changes.viewPropertyIds) {
          await tx.delete(userPropertyAccess).where(grants);
          if (role !== 'owner') await this.assignProperties(tx, user.tenantId, id, propertyIds, viewPropertyIds);
        }
        await this.audit.log(tx, user, { action: 'update', entityType: 'user', entityId: id, changes });
      });
    } catch (e) {
      rethrowPgError(e, { unique: 'Email đã được sử dụng' });
    }
  }

  async setActive(user: TenantUser, id: string, isActive: boolean) {
    if (id === user.id) throw new BadRequestException('Không thể tự khóa tài khoản của mình');
    await this.db.transaction(async (tx) => {
      const write = async () => {
        const target = userTarget(user, id);
        const [row] = await tx.select({
          isActive: users.isActive, lockedUntil: users.lockedUntil, failedLoginCount: users.failedLoginCount,
        }).from(users).where(target).for('update');
        if (!row) throw new NotFoundException('Không tìm thấy người dùng');
        const fields = { isActive, lockedUntil: null, failedLoginCount: 0 };
        const changes = diffRecords(row, fields);
        if (!changes) return;
        await tx.update(users).set({ ...fields, sessionVersion: nextSessionVersion }).where(target);
        await revokeSessions(tx, id);
        await this.audit.log(tx, user, { action: 'update', entityType: 'user', entityId: id, changes });
      };
      // Mở khóa tài khoản được tính vào giới hạn tài khoản đang hoạt động của gói.
      await (isActive ? this.limits.within(tx, user.tenantId, 'users', write) : write());
    });
  }

  async resetPassword(user: TenantUser, id: string, password: string) {
    if (user.role !== 'super_admin') throw new ForbiddenException();
    const passwordHash = await bcrypt.hash(password, 10);
    await this.db.transaction(async (tx) => {
      const [row] = await tx.update(users).set({
        passwordHash, passwordChangedAt: new Date(), failedLoginCount: 0, lockedUntil: null, sessionVersion: nextSessionVersion,
      }).where(userTarget(user, id)).returning({ id: users.id });
      if (!row) throw new NotFoundException('Không tìm thấy người dùng');
      await revokeSessions(tx, id);
      await this.audit.log(tx, user, {
        action: 'update', entityType: 'user', entityId: id, snapshot: { action: 'resetPassword' },
      });
    });
  }

  async remove(user: TenantUser, id: string) {
    if (user.role !== 'super_admin') throw new ForbiddenException();
    await this.db.transaction(async (tx) => {
      const [row] = await tx.update(users).set({
        isActive: false, deletedAt: new Date(), sessionVersion: nextSessionVersion,
      }).where(userTarget(user, id)).returning({ fullName: users.fullName, email: users.email, role: users.role });
      if (!row) throw new NotFoundException('Không tìm thấy người dùng');
      await revokeSessions(tx, id);
      const grants = await tx.delete(userPropertyAccess)
        .where(and(eq(userPropertyAccess.tenantId, user.tenantId), eq(userPropertyAccess.userId, id)))
        .returning({ propertyId: userPropertyAccess.propertyId, access: userPropertyAccess.access });
      await this.audit.log(tx, user, {
        action: 'delete', entityType: 'user', entityId: id, snapshot: { ...row, grants },
      });
    });
  }
}
