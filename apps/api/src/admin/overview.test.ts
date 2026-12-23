import type { TenantSummary } from '@mestay/shared';
import { describe, expect, it } from 'vitest';
import { lastMonths, summarizeTenants } from './overview.service';

const tenant = (patch: Partial<TenantSummary>): TenantSummary => ({
  id: patch.name ?? 'x', name: 'x', slug: 'x', homePending: false, isActive: true, propertyCount: 0, roomCount: 0, userCount: 1,
  planId: 'basic', planName: 'Basic', expiresOn: null, isTrial: false, createdAt: '2026-01-01T00:00:00.000Z', ...patch,
});

describe('Tổng quan quản trị', () => {
  it('lấy 12 tháng gần nhất, qua năm', () => {
    expect(lastMonths('2026-03-15')).toEqual([
      '2025-04', '2025-05', '2025-06', '2025-07', '2025-08', '2025-09',
      '2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03',
    ]);
    expect(lastMonths('2026-12-01', 2)).toEqual(['2026-11', '2026-12']);
  });

  it('đếm theo trạng thái gói, liệt kê khách cần nhắc và ước tính doanh thu tháng', () => {
    const today = '2026-12-23';
    const prices = new Map([['basic', 300_000], ['pro', 1_500_000]]);
    const summary = summarizeTenants([
      tenant({ name: 'Không hết hạn', planId: 'pro' }),
      tenant({ name: 'Đang dùng', expiresOn: '2027-06-30', planId: 'pro' }),
      tenant({ name: 'Sắp hết', expiresOn: '2027-01-02' }),
      tenant({ name: 'Quá hạn', expiresOn: '2026-12-20' }),
      tenant({ name: 'Chỉ xem', expiresOn: '2026-12-01' }),
      tenant({ name: 'Dùng thử mới', expiresOn: '2027-03-01', isTrial: true }),
      tenant({ name: 'Dùng thử sắp hết', expiresOn: '2026-12-30', isTrial: true, homePending: true }),
      tenant({ name: 'Tạm ngưng', expiresOn: '2026-12-01', isActive: false }),
    ], prices, today);
    expect(summary.tenantCount).toBe(8);
    expect(summary.suspendedCount).toBe(1);
    expect(summary.pendingCount).toBe(1);
    expect(summary.statusCounts).toEqual({ active: 2, trial: 2, expiring: 1, grace: 1, read_only: 1 });
    expect(summary.attention.map((t) => t.name)).toEqual(['Chỉ xem', 'Quá hạn', 'Dùng thử sắp hết', 'Sắp hết']);
    // Đang dùng (Pro) + Sắp hết + Quá hạn (Basic); không tính không hết hạn, dùng thử, chỉ xem, tạm ngưng.
    expect(summary.monthlyEstimate).toBe(1_500_000 + 300_000 * 2);
    expect(summary.noExpiryCount).toBe(1);
  });
});
