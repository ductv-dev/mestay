import {
  and, asc, desc, eq, isNull, plans, sql, tenants, tenantSubscriptions, users, type Database, type DbExecutor,
} from '@mestay/db';
import {
  renewalPeriod, todayIso,
  type TenantDetail, type TenantSubscription, type TenantSummary,
  type subscriptionVoidSchema, type tenantActiveSchema, type tenantAdjustmentSchema, type tenantInputSchema, type tenantRenewalSchema,
} from '@mestay/shared';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import type { z } from 'zod';
import { ChannelsService } from '../channels/channels.service';
import { AuditService, diffRecords } from '../common/audit.service';
import { countUsage } from '../common/plan-limits.service';
import { rethrowPgError } from '../common/pg-errors';
import type { RequestUser } from '../common/request-user';
import { DB } from '../db/db.module';
import { assignablePlan, planColumns, toPlan } from './plans.service';

const summaryColumns = {
  id: tenants.id,
  name: tenants.name,
  slug: tenants.slug,
  homePending: tenants.homePending,
  isActive: tenants.isActive,
  planId: tenants.planId,
  planName: plans.name,
  expiresOn: tenants.expiresOn,
  isTrial: tenants.isTrial,
  createdAt: tenants.createdAt,
  // Đếm giống giới hạn của gói (countUsage). Viết tên bảng tường minh trong subquery.
  propertyCount: sql<number>`(select count(*)::int from "properties" p where p."tenant_id" = "tenants"."id" and p."deleted_at" is null)`,
  roomCount: sql<number>`(select count(*)::int from "rooms" r join "properties" p on p.id = r.property_id and p.tenant_id = r.tenant_id
    where r."tenant_id" = "tenants"."id" and r."is_active" and p.is_active)`,
  userCount: sql<number>`(select count(*)::int from "users" u where u."tenant_id" = "tenants"."id" and u."is_active" and u."deleted_at" is null)`,
};

type SummaryRow = Omit<TenantSummary, 'createdAt'> & { createdAt: Date };
const toSummary = (row: SummaryRow): TenantSummary => ({ ...row, createdAt: row.createdAt.toISOString() });

/** Quản trị hệ thống: khách hàng (chủ đầu tư), gói dịch vụ và lịch sử gia hạn của họ. */
@Injectable()
export class TenantsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly channels: ChannelsService,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<TenantSummary[]> {
    const rows = await this.db.select(summaryColumns).from(tenants)
      .innerJoin(plans, eq(plans.id, tenants.planId))
      .orderBy(asc(tenants.name));
    return rows.map(toSummary);
  }

  async detail(id: string): Promise<TenantDetail> {
    const [row] = await this.db
      .select({ ...summaryColumns, phone: tenants.phone, email: tenants.email, address: tenants.address, suspendedReason: tenants.suspendedReason })
      .from(tenants)
      .innerJoin(plans, eq(plans.id, tenants.planId))
      .where(eq(tenants.id, id));
    if (!row) throw new NotFoundException('Không tìm thấy khách hàng');
    const [[plan], usage, history] = await Promise.all([
      this.db.select(planColumns).from(plans).where(eq(plans.id, row.planId)),
      countUsage(this.db, id),
      this.db.select({
        id: tenantSubscriptions.id, kind: tenantSubscriptions.kind, planId: tenantSubscriptions.planId, planName: plans.name,
        startsOn: tenantSubscriptions.startsOn, endsOn: tenantSubscriptions.endsOn, months: tenantSubscriptions.months,
        amount: tenantSubscriptions.amount, method: tenantSubscriptions.method, paidOn: tenantSubscriptions.paidOn,
        note: tenantSubscriptions.note, createdByName: tenantSubscriptions.createdByName, createdAt: tenantSubscriptions.createdAt,
        voidedAt: tenantSubscriptions.voidedAt, voidedByName: tenantSubscriptions.voidedByName, voidReason: tenantSubscriptions.voidReason,
      }).from(tenantSubscriptions)
        .innerJoin(plans, eq(plans.id, tenantSubscriptions.planId))
        .where(eq(tenantSubscriptions.tenantId, id))
        .orderBy(desc(tenantSubscriptions.createdAt), desc(tenantSubscriptions.id)),
    ]);
    const subscriptions: TenantSubscription[] = history.map((item) => ({
      ...item, createdAt: item.createdAt.toISOString(), voidedAt: item.voidedAt?.toISOString() ?? null,
    }));
    return { ...row, createdAt: row.createdAt.toISOString(), plan: toPlan(plan!), usage, subscriptions };
  }

  /** Tạo khách hàng mới kèm tài khoản chủ đầu tư và gói ban đầu (thường là dùng thử). */
  async create(actor: RequestUser, body: z.output<typeof tenantInputSchema>) {
    const passwordHash = await bcrypt.hash(body.owner.password, 10);
    try {
      return await this.db.transaction(async (tx) => {
        const plan = await assignablePlan(tx, body.planId);
        const [tenant] = await tx.insert(tenants).values({
          name: body.name || body.slug, slug: body.slug, homePending: true,
          planId: plan.id, expiresOn: body.expiresOn, isTrial: body.isTrial,
        }).returning();
        const [owner] = await tx.insert(users).values({
          tenantId: tenant!.id,
          email: body.owner.email,
          fullName: body.owner.fullName,
          role: 'owner',
          passwordHash,
        }).returning({ id: users.id });
        await this.channels.enableDefaults(tx, tenant!.id);
        await tx.insert(tenantSubscriptions).values({
          tenantId: tenant!.id, planId: plan.id, kind: body.isTrial ? 'trial' : 'adjustment',
          startsOn: todayIso(), endsOn: body.expiresOn, note: 'Tạo khách hàng', createdById: actor.id, createdByName: actor.fullName,
        });
        const admin = { ...actor, tenantId: tenant!.id };
        await this.audit.log(tx, admin, {
          action: 'create', entityType: 'tenant', entityId: tenant!.id,
          snapshot: { name: tenant!.name, slug: body.slug, plan: plan.name, expiresOn: body.expiresOn, isTrial: body.isTrial },
        });
        await this.audit.log(tx, admin, {
          action: 'create', entityType: 'user', entityId: owner!.id,
          snapshot: { fullName: body.owner.fullName, email: body.owner.email, role: 'owner' },
        });
        return { id: tenant!.id };
      });
    } catch (e) {
      rethrowPgError(e, { unique: 'Mã khách hàng hoặc email đã tồn tại' });
    }
  }

  private async lockTenant(tx: DbExecutor, id: string) {
    const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, id)).for('update');
    if (!tenant) throw new NotFoundException('Không tìm thấy khách hàng');
    return tenant;
  }

  /** Tạm ngưng: không ai trong khách hàng đăng nhập được, phiên đang mở hết hiệu lực ở request kế tiếp. */
  async setActive(actor: RequestUser, id: string, input: z.output<typeof tenantActiveSchema>) {
    await this.db.transaction(async (tx) => {
      const before = await this.lockTenant(tx, id);
      const fields = { isActive: input.isActive, suspendedReason: input.isActive ? null : input.reason };
      const changes = diffRecords(before, fields);
      if (!changes) return;
      await tx.update(tenants).set(fields).where(eq(tenants.id, id));
      await this.audit.log(tx, { ...actor, tenantId: id }, { action: 'update', entityType: 'tenant', entityId: id, changes });
    });
    return this.detail(id);
  }

  /** Gia hạn có thu tiền: kỳ mới nối tiếp ngày hết hạn, gói mới áp dụng ngay. */
  async renew(actor: RequestUser, id: string, input: z.output<typeof tenantRenewalSchema>) {
    const today = todayIso();
    if (input.paidOn > today) throw new BadRequestException('Ngày thu tiền không được sau hôm nay');
    await this.db.transaction(async (tx) => {
      const before = await this.lockTenant(tx, id);
      const plan = await assignablePlan(tx, input.planId, before.planId);
      const { startsOn, endsOn } = renewalPeriod(before.expiresOn, input.months, today);
      const [created] = await tx.insert(tenantSubscriptions).values({
        tenantId: id, planId: plan.id, kind: 'renewal', startsOn, endsOn, months: input.months, amount: input.amount,
        method: input.method, paidOn: input.paidOn, note: input.note, createdById: actor.id, createdByName: actor.fullName,
      }).returning({ id: tenantSubscriptions.id });
      const fields = { planId: plan.id, expiresOn: endsOn, isTrial: false };
      await tx.update(tenants).set(fields).where(eq(tenants.id, id));
      await this.audit.log(tx, { ...actor, tenantId: id }, {
        action: 'create', entityType: 'subscription', entityId: created!.id,
        snapshot: { kind: 'renewal', plan: plan.name, startsOn, endsOn, months: input.months, amount: input.amount, method: input.method },
        changes: diffRecords(before, fields),
      });
    });
    return this.detail(id);
  }

  /** Đổi gói hoặc ngày hết hạn không kèm thu tiền (tặng thêm ngày, chuyển gói giữa kỳ, sửa lần ghi nhầm). */
  async adjust(actor: RequestUser, id: string, input: z.output<typeof tenantAdjustmentSchema>) {
    await this.db.transaction(async (tx) => {
      const before = await this.lockTenant(tx, id);
      const plan = await assignablePlan(tx, input.planId, before.planId);
      const fields = { planId: plan.id, expiresOn: input.expiresOn, isTrial: input.isTrial };
      const changes = diffRecords(before, fields);
      if (!changes) throw new BadRequestException('Gói và ngày hết hạn không thay đổi');
      const [created] = await tx.insert(tenantSubscriptions).values({
        tenantId: id, planId: plan.id, kind: input.isTrial ? 'trial' : 'adjustment', endsOn: input.expiresOn,
        note: input.note, createdById: actor.id, createdByName: actor.fullName,
      }).returning({ id: tenantSubscriptions.id });
      await tx.update(tenants).set(fields).where(eq(tenants.id, id));
      await this.audit.log(tx, { ...actor, tenantId: id }, {
        action: 'create', entityType: 'subscription', entityId: created!.id, changes, snapshot: { kind: 'adjustment', note: input.note },
      });
    });
    return this.detail(id);
  }

  /** Hủy lần gia hạn ghi nhầm: không tính vào doanh thu, không tự đổi ngày hết hạn (dùng điều chỉnh để sửa). */
  async voidSubscription(actor: RequestUser, id: string, subscriptionId: string, input: z.output<typeof subscriptionVoidSchema>) {
    await this.db.transaction(async (tx) => {
      const [voided] = await tx.update(tenantSubscriptions)
        .set({ voidedAt: new Date(), voidedByName: actor.fullName, voidReason: input.reason })
        .where(and(
          eq(tenantSubscriptions.id, subscriptionId), eq(tenantSubscriptions.tenantId, id),
          eq(tenantSubscriptions.kind, 'renewal'), isNull(tenantSubscriptions.voidedAt),
        ))
        .returning({ amount: tenantSubscriptions.amount, paidOn: tenantSubscriptions.paidOn });
      if (!voided) throw new NotFoundException('Không tìm thấy lần gia hạn chưa hủy');
      await this.audit.log(tx, { ...actor, tenantId: id }, {
        action: 'delete', entityType: 'subscription', entityId: subscriptionId, snapshot: { ...voided, reason: input.reason },
      });
    });
    return this.detail(id);
  }
}
