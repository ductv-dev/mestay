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
import { rethrowPgError } from '../common/pg-errors';
import type { TenantUser } from '../common/request-user';
import { DB } from '../db/db.module';

@Injectable()
export class UsersService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async list(user: TenantUser): Promise<UserSummary[]> {
    const rows = await this.db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        isActive: users.isActive,
        lastLoginAt: users.lastLoginAt,
        propertyIds: sql<string[]>`coalesce(array_agg(${userPropertyAccess.propertyId}) filter (where ${userPropertyAccess.propertyId} is not null), '{}')`,
      })
      .from(users)
      .leftJoin(userPropertyAccess, eq(userPropertyAccess.userId, users.id))
      .where(eq(users.tenantId, user.tenantId))
      .groupBy(users.id)
      .orderBy(asc(users.fullName));
    return rows.map((r) => ({ ...r, lastLoginAt: r.lastLoginAt?.toISOString() ?? null }));
  }

  async create(user: TenantUser, input: z.output<typeof userInputSchema>): Promise<UserSummary> {
    if (input.role !== 'owner' && input.propertyIds.length === 0) {
      throw new BadRequestException('Quản lý / lễ tân cần được gán ít nhất một tòa');
    }
    if (input.propertyIds.length) {
      const owned = await this.db
        .select({ id: properties.id })
        .from(properties)
        .where(and(eq(properties.tenantId, user.tenantId), inArray(properties.id, input.propertyIds)));
      if (owned.length !== new Set(input.propertyIds).size) {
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
        if (input.role !== 'owner' && input.propertyIds.length) {
          await tx
            .insert(userPropertyAccess)
            .values([...new Set(input.propertyIds)].map((propertyId) => ({ userId: created!.id, propertyId })));
        }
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
    const [row] = await this.db
      .update(users)
      .set({ isActive })
      .where(and(eq(users.id, id), eq(users.tenantId, user.tenantId)))
      .returning({ id: users.id });
    if (!row) throw new NotFoundException('Không tìm thấy người dùng');
  }
}
