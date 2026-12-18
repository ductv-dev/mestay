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
} from '@mestay/db';
import type { UserSummary, userInputSchema } from '@mestay/shared';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import type { z } from 'zod';
import { AuditService } from '../common/audit.service';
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
      .leftJoin(userPropertyAccess, eq(userPropertyAccess.userId, users.id))
      .where(eq(users.tenantId, user.tenantId))
      .groupBy(users.id)
      .orderBy(asc(users.fullName));
    return rows.map((r) => ({ ...r, lastLoginAt: r.lastLoginAt?.toISOString() ?? null }));
  }

  async create(user: TenantUser, input: z.output<typeof userInputSchema>): Promise<UserSummary> {
    const editIds = [...new Set(input.propertyIds)];
    // Tòa đã có quyền sửa thì không cần thêm quyền xem.
    const viewIds = [...new Set(input.viewPropertyIds)].filter((id) => !editIds.includes(id));
    const allIds = [...editIds, ...viewIds];
    if (input.role !== 'owner' && allIds.length === 0) {
      throw new BadRequestException('Quản lý / lễ tân cần được gán ít nhất một tòa');
    }
    if (allIds.length) {
      const owned = await this.db
        .select({ id: properties.id })
        .from(properties)
        .where(and(eq(properties.tenantId, user.tenantId), inArray(properties.id, allIds)));
      if (owned.length !== allIds.length) {
        throw new BadRequestException('Có tòa không thuộc khách hàng này');
      }
    }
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
        if (input.role !== 'owner' && allIds.length) {
          await tx.insert(userPropertyAccess).values([
            ...editIds.map((propertyId) => ({
              userId: created!.id,
              propertyId,
              tenantId: user.tenantId,
              access: 'edit' as const,
            })),
            ...viewIds.map((propertyId) => ({
              userId: created!.id,
              propertyId,
              tenantId: user.tenantId,
              access: 'view' as const,
            })),
          ]);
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
