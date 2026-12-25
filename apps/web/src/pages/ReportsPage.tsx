import { useTableSort } from '@/components/common/table-sort';
import { endOfMonth, startOfMonth, type ChannelRef, type PropertyRevenue, type RevenueBreakdown } from '@mestay/shared';
import { useState } from 'react';
import { ChannelIcon } from '@/components/common/channel-icon';
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, Spinner, StatCard } from '@/components/common/page';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatNumber, formatPercent, formatShortDate, formatVND, isWeekend } from '@/lib/format';
import { PropertySelect } from '@/components/common/property-select';
import { usePropertyFilter } from '@/lib/property-filter';
import { useChannels, useProperties, useRevenue } from '@/lib/queries';
import { useTodayIso } from '@/lib/sync';

export function ReportsPage() {
  const [selectedMonth, setMonth] = useState('');
  const today = useTodayIso();
  const month = selectedMonth || today.slice(0, 7);
  const [propertyId, setPropertyId] = usePropertyFilter();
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
        <PropertySelect className="min-w-0 flex-1 sm:flex-none" value={propertyId} onChange={setPropertyId} properties={properties} />
        {isFetching && <Spinner />}
      </div>

      {error ? (
        <ErrorBlock error={error} />
      ) : isLoading || !data ? (
        <LoadingBlock />
      ) : (
        <div className="space-y-4 sm:space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <StatCard label="Doanh thu" value={formatVND(data.totalRevenue)}
              hint={data.hourlyCount ? `Gồm ${formatVND(data.hourlyRevenue ?? 0)} từ ${formatNumber(data.hourlyCount)} lượt thuê giờ` : undefined} />
            <StatCard label="Đêm phòng đã bán" value={formatNumber(data.roomNightsSold)} hint={`trên ${formatNumber(data.roomNightsAvailable)} đêm phòng`} />
            <StatCard label="Công suất phòng" value={formatPercent(data.occupancy)} />
            <StatCard label="Giá TB / đêm (ADR)" value={formatVND(data.adr)}
              hint={data.hourlyCount ? 'Không tính lượt thuê giờ' : undefined} />
          </div>

          <Card className="gap-0 py-0">
            <CardHeader className="border-b py-3">
              <CardTitle>Doanh thu theo ngày</CardTitle>
            </CardHeader>
            <DailyChart days={data.days} from={data.from} to={data.to} />
          </Card>

          <Breakdown title="Theo kênh" rows={data.byChannel} total={data.totalRevenue} channels={channels} />
          {!propertyId && data.byProperty.length > 0 && (
            <PropertyBreakdown rows={data.byProperty} total={data.totalRevenue} onSelect={setPropertyId} />
          )}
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
              {sort.header('Tên', 'pl-4 text-left')}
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

/** Doanh thu từng tòa kèm công suất và giá trung bình, để so sánh các tòa với nhau. */
function PropertyBreakdown({ rows, total, onSelect }: {
  rows: PropertyRevenue[];
  total: number;
  onSelect: (propertyId: string) => void;
}) {
  const sort = useTableSort(rows, {
    'Tòa': (r) => r.label,
    'Đêm': (r) => r.roomNights,
    'Công suất': (r) => (r.roomNightsAvailable ? r.occupancy : null),
    'Giá TB/đêm': (r) => (r.roomNights ? r.adr : null),
    'Doanh thu': (r) => r.revenue,
    'Tỷ trọng': (r) => r.revenue,
  });
  const share = (r: PropertyRevenue) => formatPercent(total ? r.revenue / total : 0);
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b py-3">
        <CardTitle>Theo tòa</CardTitle>
        <CardDescription>Công suất tính trên số phòng đang dùng của từng tòa. Bấm tên tòa để xem riêng tòa đó.</CardDescription>
      </CardHeader>
      <Table>
        <TableHeader>
          <TableRow>
            {sort.header('Tòa', 'pl-4 text-left')}
            {sort.header('Đêm', 'hidden text-right sm:table-cell')}
            {sort.header('Công suất', 'text-right')}
            {sort.header('Giá TB/đêm', 'hidden text-right sm:table-cell')}
            {sort.header('Doanh thu', 'pr-4 text-right lg:pr-2')}
            {sort.header('Tỷ trọng', 'hidden w-40 pr-4 lg:table-cell')}
          </TableRow>
        </TableHeader>
        <TableBody>
          {sort.rows.map((r) => (
            <TableRow key={r.key}>
              <TableCell className="pl-4 whitespace-normal">
                <button type="button" className="text-left font-medium wrap-anywhere hover:text-primary hover:underline" onClick={() => onSelect(r.key)}>
                  {r.label}
                </button>
                <div className="text-xs text-muted-foreground sm:hidden">
                  {formatNumber(r.roomNights)} đêm{r.roomNights > 0 && ` · TB ${formatVND(r.adr)}`}
                </div>
                <div className="text-xs text-muted-foreground lg:hidden max-sm:hidden">{share(r)} doanh thu</div>
              </TableCell>
              <TableCell className="hidden text-right tabular-nums sm:table-cell">{formatNumber(r.roomNights)}</TableCell>
              <TableCell className="text-right tabular-nums">
                {r.roomNightsAvailable ? formatPercent(r.occupancy) : <span className="text-muted-foreground" title="Tòa không còn phòng đang dùng">—</span>}
              </TableCell>
              <TableCell className="hidden text-right tabular-nums sm:table-cell">{r.roomNights ? formatVND(r.adr) : '—'}</TableCell>
              <TableCell className="pr-4 text-right tabular-nums lg:pr-2">
                {formatVND(r.revenue)}
                <div className="text-xs text-muted-foreground sm:hidden">{share(r)}</div>
              </TableCell>
              <TableCell className="hidden pr-4 lg:table-cell">
                <div className="flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${total ? (r.revenue / total) * 100 : 0}%` }} />
                  </div>
                  <span className="w-12 text-right text-xs text-muted-foreground tabular-nums">{share(r)}</span>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}

function SourceIcon({ row, channel }: { row: RevenueBreakdown; channel?: ChannelRef }) {
  if (channel) return <ChannelIcon channel={channel} className="mr-2 inline-block" />;
  // Báo cáo vẫn có thể chứa kênh đã bị ẩn khỏi danh mục.
  return row.color && <span className="mr-2 inline-block size-2 rounded-full" style={{ backgroundColor: row.color }} />;
}
