import { useTableSort } from '@/components/common/table-sort';
import { endOfMonth, startOfMonth, type ChannelRef, type RevenueBreakdown } from '@mestay/shared';
import { useState } from 'react';
import { ChannelIcon } from '@/components/common/channel-icon';
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, Spinner, StatCard } from '@/components/common/page';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatNumber, formatPercent, formatShortDate, formatVND, isWeekend } from '@/lib/format';
import { useChannels, useProperties, useRevenue } from '@/lib/queries';
import { useTodayIso } from '@/lib/sync';

export function ReportsPage() {
  const [selectedMonth, setMonth] = useState('');
  const today = useTodayIso();
  const month = selectedMonth || today.slice(0, 7);
  const [propertyId, setPropertyId] = useState('');
  const from = startOfMonth(`${month}-01`);
  const to = endOfMonth(from);
  const { data, isLoading, isFetching, error } = useRevenue(from, to, propertyId || undefined);
  const { data: properties = [] } = useProperties();
  const { data: channels } = useChannels();

  return (
    <>
      <PageHeader
        title="Báo cáo doanh thu"
        description="Tiền phòng chia đều theo đêm lưu trú. Thuê tháng tính tiền phòng đã thu sau giảm giá, không gồm điện, nước và dịch vụ."
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input type="month" className="w-auto" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label="Tháng" />
        <NativeSelect className="min-w-0 flex-1 sm:flex-none" value={propertyId} onChange={(e) => setPropertyId(e.target.value)} aria-label="Tòa">
          <NativeSelectOption value="">Tất cả tòa</NativeSelectOption>
          {properties.map((p) => (
            <NativeSelectOption key={p.id} value={p.id}>
              {p.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {isFetching && <Spinner />}
      </div>

      {error ? (
        <ErrorBlock error={error} />
      ) : isLoading || !data ? (
        <LoadingBlock />
      ) : (
        <div className="space-y-4 sm:space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <StatCard label="Doanh thu" value={formatVND(data.totalRevenue)} />
            <StatCard label="Đêm phòng đã bán" value={formatNumber(data.roomNightsSold)} hint={`trên ${formatNumber(data.roomNightsAvailable)} đêm phòng`} />
            <StatCard label="Công suất phòng" value={formatPercent(data.occupancy)} />
            <StatCard label="Giá TB / đêm (ADR)" value={formatVND(data.adr)} />
          </div>

          <Card className="gap-0 py-0">
            <CardHeader className="border-b py-3">
              <CardTitle>Doanh thu theo ngày</CardTitle>
            </CardHeader>
            <DailyChart days={data.days} from={data.from} to={data.to} />
          </Card>

          <div className="grid gap-4 sm:gap-6 xl:grid-cols-2">
            <Breakdown title="Theo kênh" rows={data.byChannel} total={data.totalRevenue} channels={channels} />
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
      <div className="flex h-40 items-end gap-px sm:h-48 sm:gap-[3px]">
        {all.map((date) => {
          const d = byDate.get(date);
          const h = d ? Math.max((d.revenue / max) * 100, 1.5) : 0;
          return (
            <div key={date} className="group relative flex h-full flex-1 items-end" title={`${formatShortDate(date)}: ${formatVND(d?.revenue ?? 0)} · ${d?.roomNights ?? 0} đêm phòng`}>
              <div className="w-full rounded-t-sm bg-primary transition-colors group-hover:bg-primary/70" style={{ height: `${h}%` }} />
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-px text-[10px] text-muted-foreground sm:gap-[3px]">
        {all.map((date, i) => (
          <div key={date} className={`flex-1 text-center ${isWeekend(date) ? 'font-medium text-foreground' : ''}`}>
            {i % 3 === 0 ? date.slice(8) : ''}
          </div>
        ))}
      </div>
    </div>
  );
}

function Breakdown({ title, rows, total, channels }: {
  title: string;
  rows: RevenueBreakdown[];
  total: number;
  channels?: ChannelRef[];
}) {
  const sort = useTableSort(rows, {
    'Tên': (r) => r.label,
    'Đêm': (r) => r.roomNights,
    'Doanh thu': (r) => r.revenue,
    'Tỷ trọng': (r) => r.revenue,
  });
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b py-3">
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      {rows.length === 0 ? (
        <EmptyState title="Chưa có dữ liệu" />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              {sort.header('Tên', 'pl-4')}
              {sort.header('Đêm', 'text-right')}
              {sort.header('Doanh thu', 'text-right')}
              {sort.header('Tỷ trọng', 'hidden w-40 pr-4 sm:table-cell')}
            </TableRow>
          </TableHeader>
          <TableBody>
            {sort.rows.map((r) => (
              <TableRow key={r.key}>
                <TableCell className="pl-4 font-medium whitespace-normal">
                  <SourceIcon row={r} channel={channels?.find((c) => c.id === r.key)} />
                  {r.label}
                  <div className="text-xs font-normal text-muted-foreground sm:hidden">
                    {formatPercent(total ? r.revenue / total : 0)}
                  </div>
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatNumber(r.roomNights)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatVND(r.revenue)}</TableCell>
                <TableCell className="hidden pr-4 sm:table-cell">
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${total ? (r.revenue / total) * 100 : 0}%`, ...(r.color ? { backgroundColor: r.color } : {}) }}
                      />
                    </div>
                    <span className="w-12 text-right text-xs text-muted-foreground tabular-nums">
                      {formatPercent(total ? r.revenue / total : 0)}
                    </span>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  );
}

function SourceIcon({ row, channel }: { row: RevenueBreakdown; channel?: ChannelRef }) {
  if (channel) return <ChannelIcon channel={channel} className="mr-2 inline-block" />;
  // Báo cáo vẫn có thể chứa kênh đã bị ẩn khỏi danh mục.
  return row.color && <span className="mr-2 inline-block size-2 rounded-full" style={{ backgroundColor: row.color }} />;
}
