import { PAYMENT_LABELS, type AdminOverview, type MonthlyRevenue } from '@mestay/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { DataTable, EmptyState, ErrorBlock, LoadingBlock, PageHeader, Panel, PanelHeader, StatCard } from '@/components/common/page';
import { SubscriptionPill, expiryText } from '@/components/common/subscription';
import { api } from '@/lib/api';
import { formatDate, formatVND } from '@/lib/format';
import { keys } from '@/lib/queries';
import { cn } from '@/lib/utils';

/** 1.250.000 → "1,3 tr"; 85.000 → "85k". Dùng cho nhãn ngắn trên biểu đồ. */
export function compactVND(value: number) {
  const short = (n: number) => n.toFixed(1).replace(/\.0$/, '').replace('.', ',');
  if (value >= 1e9) return `${short(value / 1e9)} tỷ`;
  if (value >= 1e6) return `${short(value / 1e6)} tr`;
  if (value >= 1e3) return `${Math.round(value / 1e3)}k`;
  return String(value);
}

const monthName = (month: string) => `Tháng ${month.slice(5)}/${month.slice(0, 4)}`;

/** Quản trị hệ thống: tình hình khách hàng, gói và tiền thu từ gia hạn. */
export function AdminOverviewPage() {
  const { data, error } = useQuery({
    queryKey: keys.adminOverview,
    queryFn: ({ signal }) => api<AdminOverview>('/admin/overview', { signal }),
  });
  if (error) return <ErrorBlock error={error} />;
  if (!data) return <LoadingBlock />;

  const s = data.statusCounts;
  const overdue = s.grace + s.read_only;
  const thisMonth = data.revenue.at(-1)!;

  return (
    <>
      <PageHeader title="Tổng quan" description="Khách hàng, gói dịch vụ và tiền thu từ gia hạn." />
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Khách hàng" value={data.tenantCount}
            hint={[`${s.trial} dùng thử`, data.suspendedCount ? `${data.suspendedCount} tạm ngưng` : null, data.pendingCount ? `${data.pendingCount} chờ thiết lập` : null].filter(Boolean).join(' · ')} />
          <StatCard label="Cần gia hạn" value={s.expiring + overdue} tone={overdue ? 'danger' : 'default'}
            hint={`${s.expiring} sắp hết hạn · ${s.grace} quá hạn · ${s.read_only} chỉ xem`} />
          <StatCard label="Thu tháng này" value={formatVND(thisMonth.amount)}
            hint={thisMonth.count ? `${thisMonth.count} lần gia hạn` : 'Chưa có lần gia hạn nào'} />
          <StatCard label="Ước tính mỗi tháng" value={formatVND(data.monthlyEstimate)}
            hint={`Theo giá gói của khách trả phí${data.noExpiryCount ? `, không tính ${data.noExpiryCount} khách không hết hạn` : ''}`} />
        </div>

        <Panel>
          <PanelHeader title="Cần nhắc gia hạn" description="Sắp hết hạn trong 14 ngày, đã quá hạn hoặc đang chỉ xem. Hết hạn sớm nhất ở trên." />
          {!data.attention.length ? (
            <EmptyState title="Không có khách nào sắp hết hạn" />
          ) : (
            <DataTable>
              <thead>
                <tr>
                  <th>Khách hàng</th>
                  <th className="max-sm:hidden">Gói</th>
                  <th className="max-sm:hidden">Hết hạn</th>
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {data.attention.map((tenant) => (
                  <tr key={tenant.id}>
                    <td className="font-medium">
                      <Link className="wrap-anywhere text-primary hover:underline" to={`/admin/tenants/${tenant.id}`}>{tenant.name}</Link>
                      <div className="text-xs font-normal text-muted-foreground sm:hidden">{tenant.planName} · {expiryText(tenant.expiresOn)}</div>
                    </td>
                    <td className="max-sm:hidden">{tenant.planName}</td>
                    <td className="whitespace-nowrap text-muted-foreground max-sm:hidden">{expiryText(tenant.expiresOn)}</td>
                    <td><SubscriptionPill subscription={tenant} /></td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </Panel>

        <div className="grid gap-4 lg:grid-cols-3">
          <Panel className="lg:col-span-2">
            <PanelHeader title="Tiền thu từ gia hạn" description="12 tháng gần nhất, theo ngày thu. Không tính lần gia hạn đã hủy." />
            <RevenueChart months={data.revenue} />
          </Panel>
          <Panel>
            <PanelHeader title="Khách theo gói" description="Kể cả khách tạm ngưng" />
            <ul className="space-y-3 px-4 py-3">
              {data.plans.map((plan) => (
                <li key={plan.planId} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium">{plan.planName}</span>
                    <span className="tabular-nums text-muted-foreground">{plan.tenantCount} khách</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-primary/10" role="presentation">
                    <div className="h-full rounded-full bg-primary"
                      style={{ width: `${data.tenantCount ? (plan.tenantCount / data.tenantCount) * 100 : 0}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        </div>

        <Panel>
          <PanelHeader title="Lần thu gần đây" />
          {!data.recentRenewals.length ? (
            <EmptyState title="Chưa có lần gia hạn nào" />
          ) : (
            <DataTable>
              <thead>
                <tr>
                  <th>Khách hàng</th>
                  <th className="max-sm:hidden">Gói</th>
                  <th className="text-right">Số tiền</th>
                  <th className="max-sm:hidden">Ngày thu</th>
                </tr>
              </thead>
              <tbody>
                {data.recentRenewals.map((item) => (
                  <tr key={item.id}>
                    <td className="font-medium">
                      <Link className="wrap-anywhere text-primary hover:underline" to={`/admin/tenants/${item.tenantId}`}>{item.tenantName}</Link>
                      <div className="text-xs font-normal text-muted-foreground sm:hidden">
                        {item.planName} · {item.months} tháng · {formatDate(item.paidOn)}
                      </div>
                    </td>
                    <td className="max-sm:hidden">{item.planName} · {item.months} tháng</td>
                    <td className="text-right">
                      <div className="font-medium tabular-nums">{formatVND(item.amount)}</div>
                      <div className="text-xs text-muted-foreground">{PAYMENT_LABELS[item.method]}</div>
                    </td>
                    <td className="whitespace-nowrap text-muted-foreground max-sm:hidden">{formatDate(item.paidOn)}</td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </Panel>
      </div>
    </>
  );
}

/**
 * Cột theo tháng, một màu. Chỉ ghi số ở tháng cao nhất và tháng này; rê chuột hoặc chọn cột
 * để xem số của tháng đó ở dòng phía trên. Bảng số liệu nằm ngay dưới biểu đồ.
 */
function RevenueChart({ months }: { months: MonthlyRevenue[] }) {
  const last = months.length - 1;
  const [active, setActive] = useState(last);
  const max = Math.max(...months.map((m) => m.amount));
  if (!max) return <EmptyState title="Chưa thu khoản nào trong 12 tháng" />;
  const peak = months.findIndex((m) => m.amount === max);
  const current = months[active]!;

  return (
    <div className="px-4 pt-3 pb-3">
      <p className="text-sm" aria-live="polite">
        <span className="text-muted-foreground">{monthName(current.month)}: </span>
        <span className="font-semibold tabular-nums">{formatVND(current.amount)}</span>
        {current.count > 0 && <span className="text-muted-foreground"> · {current.count} lần gia hạn</span>}
      </p>
      <div className="mt-2 flex h-44 items-end gap-0.5 border-b border-border pt-6" onMouseLeave={() => setActive(last)}>
        {months.map((m, i) => (
          <button
            key={m.month}
            type="button"
            aria-label={`${monthName(m.month)}: ${formatVND(m.amount)}`}
            aria-pressed={i === active}
            onMouseEnter={() => setActive(i)}
            onFocus={() => setActive(i)}
            onClick={() => setActive(i)}
            className="group flex h-full flex-1 items-end justify-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span
              className="relative block w-full max-w-6 rounded-t bg-primary group-hover:bg-primary/75"
              style={{ height: m.amount ? `${Math.max((m.amount / max) * 100, 2)}%` : 0 }}
            >
              {m.amount > 0 && (i === peak || i === last) && (
                <span className={cn(
                  'absolute bottom-full mb-1 text-[11px] font-medium whitespace-nowrap tabular-nums text-foreground',
                  // Cột đầu và cuối canh nhãn vào trong để không tràn khỏi khung.
                  i === 0 ? 'left-0' : i === last ? 'right-0' : 'left-1/2 -translate-x-1/2',
                )}>
                  {compactVND(m.amount)}
                </span>
              )}
            </span>
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex gap-0.5 text-[11px] text-muted-foreground" aria-hidden>
        {months.map((m, i) => (
          <div key={m.month} className={cn('flex-1 text-center tabular-nums', i === active && 'font-semibold text-foreground')}>
            {m.month.endsWith('-01') ? `1/${m.month.slice(2, 4)}` : Number(m.month.slice(5))}
          </div>
        ))}
      </div>
      <details className="mt-3 text-sm">
        <summary className="inline-flex min-h-10 cursor-pointer items-center text-primary">Xem bảng số liệu</summary>
        <table className="mt-1 w-full text-sm">
          <thead className="text-muted-foreground">
            <tr><th className="py-1 text-left font-medium">Tháng</th><th className="py-1 text-right font-medium">Lần</th><th className="py-1 text-right font-medium">Số tiền</th></tr>
          </thead>
          <tbody>
            {[...months].reverse().map((m) => (
              <tr key={m.month} className="border-t">
                <td className="py-1">{monthName(m.month)}</td>
                <td className="py-1 text-right tabular-nums">{m.count}</td>
                <td className="py-1 text-right tabular-nums">{formatVND(m.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
