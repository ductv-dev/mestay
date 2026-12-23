import { and, asc, eq, ne, plans, sql, type Database, type DbExecutor } from '@mestay/db';
import { onLanding, type Plan, type planInputSchema, type PublicPlan } from '@mestay/shared';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { z } from 'zod';
import { AuditService, diffRecords, snapshotOf } from '../common/audit.service';
import { rethrowPgError } from '../common/pg-errors';
import type { RequestUser } from '../common/request-user';
import { DB } from '../db/db.module';
import { affectsLanding, LandingPublisher } from './landing-publisher.service';

type PlanInput = z.output<typeof planInputSchema>;
const DUPLICATE_NAME = 'Đã có gói trùng tên';
/** Khóa advisory cho việc đổi gói đề xuất: hai người cùng chọn thì lần lượt, người sau thắng. */
const FEATURED_LOCK_KEY = 4_200_117;

/** Chỉ gói đang hiện trên landing mới làm gói đề xuất được. */
export function normalized(input: PlanInput): PlanInput {
  return { ...input, isFeatured: input.isFeatured && onLanding(input) };
}

export const planColumns = {
  id: plans.id,
  name: plans.name,
  description: plans.description,
  priceMonthly: plans.priceMonthly,
  priceYearlyMonthly: plans.priceYearlyMonthly,
  maxProperties: plans.maxProperties,
  maxRooms: plans.maxRooms,
  maxUsers: plans.maxUsers,
  isActive: plans.isActive,
  showOnLanding: plans.showOnLanding,
  isFeatured: plans.isFeatured,
  createdAt: plans.createdAt,
  updatedAt: plans.updatedAt,
  // Viết tên bảng tường minh: drizzle bỏ tiền tố bảng trong select một bảng.
  tenantCount: sql<number>`(select count(*)::int from "tenants" t where t."plan_id" = "plans"."id")`,
};

export function toPlan(row: { createdAt: Date; updatedAt: Date } & Omit<Plan, 'createdAt' | 'updatedAt'>): Plan {
  return { ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}

/** Gói được chọn cho khách hàng: gói ngừng bán chỉ giữ được cho khách hàng đang dùng nó. */
export async function assignablePlan(tx: DbExecutor, planId: string, currentPlanId?: string) {
  const [plan] = await tx.select().from(plans).where(eq(plans.id, planId));
  if (!plan) throw new NotFoundException('Không tìm thấy gói dịch vụ');
  if (!plan.isActive && plan.id !== currentPlanId) throw new BadRequestException('Gói này đã ngừng bán, hãy chọn gói khác');
  return plan;
}

/** Quản trị hệ thống tạo và sửa gói dịch vụ. Không xóa gói, chỉ ngừng bán. */
@Injectable()
export class PlansService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly landing: LandingPublisher,
  ) {}

  async list(): Promise<Plan[]> {
    const rows = await this.db.select(planColumns).from(plans).orderBy(asc(plans.priceMonthly), asc(plans.name));
    return rows.map(toPlan);
  }

  /** Gói hiện trên landing: đang bán và bật hiện. Không kèm số khách hàng. */
  listPublic(): Promise<PublicPlan[]> {
    return this.db
      .select({
        id: plans.id,
        name: plans.name,
        description: plans.description,
        priceMonthly: plans.priceMonthly,
        priceYearlyMonthly: plans.priceYearlyMonthly,
        isFeatured: plans.isFeatured,
        maxProperties: plans.maxProperties,
        maxRooms: plans.maxRooms,
        maxUsers: plans.maxUsers,
      })
      .from(plans)
      .where(and(eq(plans.isActive, true), eq(plans.showOnLanding, true)))
      .orderBy(asc(plans.priceMonthly), asc(plans.name));
  }

  private async get(id: string): Promise<Plan> {
    const [row] = await this.db.select(planColumns).from(plans).where(eq(plans.id, id));
    if (!row) throw new NotFoundException('Không tìm thấy gói dịch vụ');
    return toPlan(row);
  }

  /** Bỏ gói đề xuất cũ khi chọn gói khác, ghi nhật ký từng gói bị bỏ. */
  private async unfeatureOthers(tx: DbExecutor, actor: RequestUser, keepId: string | null) {
    await tx.execute(sql`select pg_advisory_xact_lock(${FEATURED_LOCK_KEY})`);
    const cleared = await tx
      .update(plans)
      .set({ isFeatured: false })
      .where(keepId ? and(eq(plans.isFeatured, true), ne(plans.id, keepId)) : eq(plans.isFeatured, true))
      .returning({ id: plans.id });
    for (const { id } of cleared) {
      await this.audit.log(tx, actor, { action: 'update', entityType: 'plan', entityId: id, changes: { isFeatured: [true, false] } });
    }
  }

  async create(actor: RequestUser, rawInput: PlanInput): Promise<Plan> {
    const input = normalized(rawInput);
    try {
      const id = await this.db.transaction(async (tx) => {
        if (input.isFeatured) await this.unfeatureOthers(tx, actor, null);
        const [row] = await tx.insert(plans).values(input).returning();
        await this.audit.log(tx, actor, { action: 'create', entityType: 'plan', entityId: row!.id, snapshot: snapshotOf(row!) });
        return row!.id;
      });
      if (affectsLanding(null, input, true)) this.landing.schedule();
      return this.get(id);
    } catch (e) {
      rethrowPgError(e, { unique: DUPLICATE_NAME });
    }
  }

  async update(actor: RequestUser, id: string, rawInput: PlanInput): Promise<Plan> {
    const input = normalized(rawInput);
    try {
      const landing = await this.db.transaction(async (tx) => {
        if (input.isFeatured) await this.unfeatureOthers(tx, actor, id);
        const [before] = await tx.select().from(plans).where(eq(plans.id, id)).for('update');
        if (!before) throw new NotFoundException('Không tìm thấy gói dịch vụ');
        const [after] = await tx.update(plans).set(input).where(eq(plans.id, id)).returning();
        const changes = diffRecords(before, after!);
        if (changes) await this.audit.log(tx, actor, { action: 'update', entityType: 'plan', entityId: id, changes });
        return affectsLanding(before, after!, changes !== null);
      });
      if (landing) this.landing.schedule();
      return this.get(id);
    } catch (e) {
      rethrowPgError(e, { unique: DUPLICATE_NAME });
    }
  }
}
