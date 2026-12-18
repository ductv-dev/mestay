import { endOfMonth, startOfMonth, todayIso, type RevenueBreakdown } from '@mestay/shared';
import { useState } from 'react';
import { Card, CardHeader, StatCard } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/form';
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, Spinner, Table } from '@/components/ui/misc';
import { formatNumber, formatPercent, formatShortDate, formatVND, isWeekend } from '@/lib/format';
import { useProperties, useRevenue } from '@/lib/queries';

export function ReportsPage() {
  const [month, setMonth] = useState(todayIso().slice(0, 7));
  const [propertyId, setPropertyId] = useState('');
  const from = startOfMonth(`${month}-01`);
  const to = endOfMonth(from);
  const { data, isLoading, isFetching, error } = useRevenue(from, to, propertyId || undefined);
  const { data: properties = [] } = useProperties();

  return (
    <>
      <PageHeader
        title="Báo cáo doanh thu"
        description="Doanh thu tính theo đêm lưu trú: tiền mỗi booking chia đều cho số đêm. Booking từ OTA cần nhập số tiền để được tính."
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input type="month" className="w-auto" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        <Select className="w-auto" value={propertyId} onChange={(e) => setPropertyId(e.target.value)}>
          <option value="">Tất cả tòa</option>
          {properties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
        {isFetching && <Spinner />}
      </div>

      {error ? (
        <ErrorBlock error={error} />
      ) : isLoading || !data ? (
        <LoadingBlock />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Doanh thu" value={formatVND(data.totalRevenue)} />
            <StatCard label="Đêm phòng đã bán" value={formatNumber(data.roomNightsSold)} hint={`trên ${formatNumber(data.roomNightsAvailable)} đêm phòng`} />
            <StatCard label="Công suất phòng" value={formatPercent(data.occupancy)} />
            <StatCard label="Giá trung bình / đêm (ADR)" value={formatVND(data.adr)} />
          </div>

          <Card>
            <CardHeader title="Doanh thu theo ngày" />
            <DailyChart days={data.days} from={data.from} to={data.to} />
          </Card>

          <div className="grid gap-6 xl:grid-cols-2">
            <Breakdown title="Theo kênh" rows={data.byChannel} total={data.totalRevenue} />
            <Breakdown title="Theo tòa" rows={data.byProperty} total={data.totalRevenue} />
          </div>
        </div>
      )}
    </>
  );
}

function DailyChart({ days, from, to }: { days: { date: string; revenue: number; roomNights: number }[]; from: string; to: string }) {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const all: string[] = [];
  for (let d = from; d <= to; ) {
    all.push(d);
    const next = new Date(`${d}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    d = next.toISOString().slice(0, 10);
  }
  const max = Math.max(1, ...days.map((d) => d.revenue));
  if (!days.length) return <EmptyState title="Chưa có doanh thu trong khoảng này" />;

  return (
    <div className="px-4 pt-4 pb-3">
      <div className="flex h-48 items-end gap-[3px]">
        {all.map((date) => {
          const d = byDate.get(date);
          const h = d ? Math.max((d.revenue / max) * 100, 1.5) : 0;
          return (
            <div key={date} className="group relative flex h-full flex-1 items-end" title={`${formatShortDate(date)}: ${formatVND(d?.revenue ?? 0)} · ${d?.roomNights ?? 0} đêm phòng`}>
              <div className="w-full rounded-t-sm bg-brand-600 transition-colors group-hover:bg-brand-800" style={{ height: `${h}%` }} />
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-[3px] text-[10px] text-slate-500">
        {all.map((date, i) => (
          <div key={date} className={`flex-1 text-center ${isWeekend(date) ? 'font-medium text-slate-700' : ''}`}>
            {i % 2 === 0 ? date.slice(8) : ''}
          </div>
        ))}
      </div>
    </div>
  );
}

function Breakdown({ title, rows, total }: { title: string; rows: RevenueBreakdown[]; total: number }) {
  return (
    <Card>
      <CardHeader title={title} />
      {rows.length === 0 ? (
        <EmptyState title="Chưa có dữ liệu" />
      ) : (
        <Table>
          <thead>
            <tr>
              <th />
              <th className="text-right">Đêm phòng</th>
              <th className="text-right">Doanh thu</th>
              <th className="w-40">Tỷ trọng</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td className="font-medium">
                  {r.color && <span className="mr-2 inline-block size-2 rounded-full" style={{ backgroundColor: r.color }} />}
                  {r.label}
                </td>
                <td className="text-right tabular-nums">{formatNumber(r.roomNights)}</td>
                <td className="text-right tabular-nums">{formatVND(r.revenue)}</td>
                <td>
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-brand-600"
                        style={{ width: `${total ? (r.revenue / total) * 100 : 0}%`, ...(r.color ? { backgroundColor: r.color } : {}) }}
                      />
                    </div>
                    <span className="w-12 text-right text-xs text-slate-500 tabular-nums">{formatPercent(total ? r.revenue / total : 0)}</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}
