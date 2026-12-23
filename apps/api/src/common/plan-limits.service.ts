import { eq, plans, sql, tenants, type Database, type DbExecutor } from '@mestay/db';
import { planLimitMessage, type PlanLimit, type PlanUsage } from '@mestay/shared';
import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DB } from '../db/db.module';

const LIMIT_COLUMN = {
  properties: 'maxProperties',
  rooms: 'maxRooms',
  users: 'maxUsers',
} as const satisfies Record<PlanLimit, keyof typeof plans.$inferSelect>;

/**
 * Đếm mức đang dùng theo cách kiểm tra giới hạn của gói:
 * tòa chưa xóa, phòng đang bán trong tòa đang hoạt động, tài khoản đang hoạt động.
 */
export async function countUsage(db: Database | DbExecutor, tenantId: string): Promise<PlanUsage> {
  const [row] = await db.execute<{ properties: number; rooms: number; users: number }>(sql`
    select
      (select count(*)::int from "properties" p where p."tenant_id" = ${tenantId} and p."deleted_at" is null) as "properties",
      (select count(*)::int from "rooms" r join "properties" p on p."id" = r."property_id" and p."tenant_id" = r."tenant_id"
        where r."tenant_id" = ${tenantId} and r."is_active" and p."is_active") as "rooms",
      (select count(*)::int from "users" u where u."tenant_id" = ${tenantId} and u."is_active" and u."deleted_at" is null) as "users"
  `);
  return { properties: row!.properties, rooms: row!.rooms, users: row!.users };
}

/** Chỉ chặn khi thao tác làm tăng mức dùng vượt giới hạn; khách hàng đã vượt (sau khi hạ gói) vẫn sửa được. */
export function exceedsLimit(max: number | null, before: number, after: number) {
  return max !== null && after > max && after > before;
}

@Injectable()
export class PlanLimits {
  constructor(@Inject(DB) private readonly db: Database) {}

  usage(tenantId: string) {
    return countUsage(this.db, tenantId);
  }

  /**
   * Chạy `write` trong giao dịch `tx` rồi kiểm tra giới hạn `limit` của gói.
   * Khóa dòng tenant trước mọi khóa khác trong giao dịch: các thao tác thêm đồng thời chờ nhau,
   * nhưng không chặn khóa khóa ngoại (FOR KEY SHARE) của các thao tác ghi bình thường.
   */
  async within<T>(tx: DbExecutor, tenantId: string, limit: PlanLimit, write: () => Promise<T>): Promise<T> {
    const [plan] = await tx
      .select({ name: plans.name, max: plans[LIMIT_COLUMN[limit]] })
      .from(tenants)
      .innerJoin(plans, eq(plans.id, tenants.planId))
      .where(eq(tenants.id, tenantId))
      .for('no key update', { of: tenants });
    if (!plan) throw new NotFoundException('Không tìm thấy khách hàng');
    if (plan.max === null) return write();
    const before = (await countUsage(tx, tenantId))[limit];
    const result = await write();
    const after = (await countUsage(tx, tenantId))[limit];
    if (exceedsLimit(plan.max, before, after)) throw new ForbiddenException(planLimitMessage(plan.name, limit, plan.max));
    return result;
  }
}
