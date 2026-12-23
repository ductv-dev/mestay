import { and, asc, eq, plans, sql, type Database, type DbExecutor } from '@mestay/db';
import type { Plan, planInputSchema, PublicPlan } from '@mestay/shared';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { z } from 'zod';
import { AuditService, diffRecords, snapshotOf } from '../common/audit.service';
import { rethrowPgError } from '../common/pg-errors';
import type { RequestUser } from '../common/request-user';
import { DB } from '../db/db.module';
import { affectsLanding, LandingPublisher } from './landing-publisher.service';

type PlanInput = z.output<typeof planInputSchema>;
const DUPLICATE_NAME = 'Đã có gói trùng tên';

export const planColumns = {
  id: plans.id,
  name: plans.name,
  description: plans.description,
  priceMonthly: plans.priceMonthly,
  maxProperties: plans.maxProperties,
  maxRooms: plans.maxRooms,
  maxUsers: plans.maxUsers,
  isActive: plans.isActive,
  showOnLanding: plans.showOnLanding,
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
        name: plans.name,
        description: plans.description,
        priceMonthly: plans.priceMonthly,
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

  async create(actor: RequestUser, input: PlanInput): Promise<Plan> {
    try {
      const id = await this.db.transaction(async (tx) => {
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

  async update(actor: RequestUser, id: string, input: PlanInput): Promise<Plan> {
    try {
      const landing = await this.db.transaction(async (tx) => {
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
