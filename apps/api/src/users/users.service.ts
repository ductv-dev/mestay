import {
  and,
  asc,
  eq,
  inArray,
  properties,
  sql,
  userPropertyAccess,
  users,
  type Database,
  type DbExecutor,
} from '@mestay/db';
import type { UserSummary, UserUpdate, userInputSchema } from '@mestay/shared';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import type { z } from 'zod';
import { AuditService, diffRecords } from '../common/audit.service';
import { rethrowPgError } from '../common/pg-errors';
import type { TenantUser } from '../common/request-user';
import { DB } from '../db/db.module';

@Injectable()
export class UsersService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  async list(user: TenantUser): Promise<UserSummary[]> {
    const rows = await this.db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        isActive: users.isActive,
        lastLoginAt: users.lastLoginAt,
        propertyIds: sql<string[]>`coalesce(array_agg(${userPropertyAccess.propertyId}) filter (where ${userPropertyAccess.access} = 'edit'), '{}')`,
        viewPropertyIds: sql<string[]>`coalesce(array_agg(${userPropertyAccess.propertyId}) filter (where ${userPropertyAccess.access} = 'view'), '{}')`,
      })
      .from(users)
      .leftJoin(userPropertyAccess, and(
        eq(userPropertyAccess.userId, users.id),
        eq(userPropertyAccess.tenantId, user.tenantId),
      ))
      .where(eq(users.tenantId, user.tenantId))
      .groupBy(users.id)
      .orderBy(asc(users.fullName));
    return rows.map((r) => ({ ...r, lastLoginAt: r.lastLoginAt?.toISOString() ?? null }));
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
      .where(and(eq(properties.tenantId, tenantId), inArray(properties.id, allIds)));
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
      const id = await this.db.transaction(async (tx) => {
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
      });
      const result = (await this.list(user)).find((u) => u.id === id);
      return result!;
    } catch (e) {
      rethrowPgError(e, { unique: 'Email đã được sử dụng' });
    }
  }

  async update(user: TenantUser, id: string, input: UserUpdate) {
    const target = and(eq(users.id, id), eq(users.tenantId, user.tenantId));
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
        if (employee.role === 'owner' || id === user.id) {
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
        await tx.update(users).set({ fullName, email, role }).where(target);
        if (changes.propertyIds || changes.viewPropertyIds) {
          await tx.delete(userPropertyAccess).where(grants);
          await this.assignProperties(tx, user.tenantId, id, propertyIds, viewPropertyIds);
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
      const [row] = await tx
        .update(users)
        .set({ isActive })
        .where(and(eq(users.id, id), eq(users.tenantId, user.tenantId)))
        .returning({ id: users.id });
      if (!row) throw new NotFoundException('Không tìm thấy người dùng');
      await this.audit.log(tx, user, {
        action: 'update',
        entityType: 'user',
        entityId: id,
        changes: { isActive: [!isActive, isActive] },
      });
    });
  }
}
