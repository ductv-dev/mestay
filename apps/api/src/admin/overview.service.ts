import { and, desc, eq, gte, isNull, plans, sql, tenants, tenantSubscriptions, type Database } from '@mestay/db';
import {
  SUBSCRIPTION_WARNING_DAYS,
  subscriptionState,
  todayIso,
  type AdminOverview,
  type MonthlyRevenue,
  type SubscriptionStatus,
  type TenantSummary,
} from '@mestay/shared';
import { Inject, Injectable } from '@nestjs/common';
import { DB } from '../db/db.module';
import { TenantsService } from './tenants.service';

/** 12 tháng 'YYYY-MM' kết thúc ở tháng của `today`, cũ đến mới. */
export function lastMonths(today: string, count = 12): string[] {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7)) - 1;
  return Array.from({ length: count }, (_, i) => {
    const index = year * 12 + month - (count - 1 - i);
    return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
  });
}

/** Gom số khách theo trạng thái gói, danh sách cần nhắc và doanh thu ước tính mỗi tháng. */
export function summarizeTenants(list: TenantSummary[], prices: Map<string, number>, today: string) {
  const statusCounts: Record<SubscriptionStatus, number> = { active: 0, trial: 0, expiring: 0, grace: 0, read_only: 0 };
  const attention: TenantSummary[] = [];
  let monthlyEstimate = 0;
  let noExpiryCount = 0;
  for (const tenant of list) {
    if (!tenant.isActive) continue;
    const { status, daysLeft } = subscriptionState(tenant, today);
    statusCounts[status] += 1;
    if (!tenant.expiresOn) noExpiryCount += 1;
    else if (status !== 'trial' && status !== 'read_only') monthlyEstimate += prices.get(tenant.planId) ?? 0;
    const trialEnding = status === 'trial' && daysLeft !== null && daysLeft < SUBSCRIPTION_WARNING_DAYS;
    if (status === 'expiring' || status === 'grace' || status === 'read_only' || trialEnding) attention.push(tenant);
  }
  attention.sort((a, b) => a.expiresOn!.localeCompare(b.expiresOn!) || a.name.localeCompare(b.name, 'vi'));
  return {
    tenantCount: list.length,
    suspendedCount: list.filter((tenant) => !tenant.isActive).length,
    pendingCount: list.filter((tenant) => tenant.isActive && tenant.homePending).length,
    statusCounts,
    attention,
    monthlyEstimate,
    noExpiryCount,
  };
}

/** Quản trị hệ thống: số liệu tổng quan về khách hàng, gói và doanh thu gia hạn. */
@Injectable()
export class OverviewService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly tenants: TenantsService,
  ) {}

  async overview(): Promise<AdminOverview> {
    const today = todayIso();
    const months = lastMonths(today);
    const renewal = and(eq(tenantSubscriptions.kind, 'renewal'), isNull(tenantSubscriptions.voidedAt));
    const month = sql<string>`to_char(${tenantSubscriptions.paidOn}, 'YYYY-MM')`;
    const [list, planRows, revenueRows, recent] = await Promise.all([
      this.tenants.list(),
      this.db.select({ id: plans.id, name: plans.name, price: plans.priceMonthly }).from(plans).orderBy(plans.priceMonthly, plans.name),
      this.db
        .select({ month, amount: sql<number>`sum(${tenantSubscriptions.amount})`.mapWith(Number), count: sql<number>`count(*)`.mapWith(Number) })
        .from(tenantSubscriptions)
        .where(and(renewal, gte(tenantSubscriptions.paidOn, `${months[0]}-01`)))
        .groupBy(month),
      this.db
        .select({
          id: tenantSubscriptions.id, tenantId: tenantSubscriptions.tenantId, tenantName: tenants.name, planName: plans.name,
          months: tenantSubscriptions.months, amount: tenantSubscriptions.amount, method: tenantSubscriptions.method, paidOn: tenantSubscriptions.paidOn,
        })
        .from(tenantSubscriptions)
        .innerJoin(tenants, eq(tenants.id, tenantSubscriptions.tenantId))
        .innerJoin(plans, eq(plans.id, tenantSubscriptions.planId))
        .where(renewal)
        .orderBy(desc(tenantSubscriptions.paidOn), desc(tenantSubscriptions.createdAt))
        .limit(8),
    ]);
    const byMonth = new Map(revenueRows.map((row) => [row.month, row]));
    const revenue: MonthlyRevenue[] = months.map((key) => ({ month: key, amount: byMonth.get(key)?.amount ?? 0, count: byMonth.get(key)?.count ?? 0 }));
    const summary = summarizeTenants(list, new Map(planRows.map((plan) => [plan.id, plan.price])), today);
    return {
      ...summary,
      plans: planRows.map((plan) => ({
        planId: plan.id, planName: plan.name, tenantCount: list.filter((tenant) => tenant.planId === plan.id).length,
      })),
      revenue,
      // Lần gia hạn luôn có số tháng, hình thức và ngày thu (CHECK tenant_subscriptions_renewal_check).
      recentRenewals: recent.map((row) => ({ ...row, months: row.months!, method: row.method!, paidOn: row.paidOn! })),
    };
  }
}
