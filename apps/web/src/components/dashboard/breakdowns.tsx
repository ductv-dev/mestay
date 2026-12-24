import type { PropertyRevenue, PropertyToday, RevenueBreakdown } from '@mestay/shared';
import { useState } from 'react';
import { useTableSort } from '@/components/common/table-sort';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@/components/ui/table';
import { formatNumber, formatPercent, formatVND } from '@/lib/format';

const TOP_CHANNELS = 5;

const share = (value: number, total: number) => (total > 0 ? value / total : 0);

/** Doanh thu theo kênh bán: chấm màu của kênh, thanh tỉ trọng, gộp kênh nhỏ vào "Kênh khác". */
export function ChannelShare({ rows, total }: { rows: RevenueBreakdown[]; total: number }) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded || rows.length <= TOP_CHANNELS + 1 ? rows : rows.slice(0, TOP_CHANNELS);
  const rest = rows.slice(shown.length);
  const other = rest.length
    ? { key: 'other', label: `${rest.length} kênh khác`, color: 'var(--muted-foreground)', revenue: rest.reduce((s, r) => s + r.revenue, 0), roomNights: rest.reduce((s, r) => s + r.roomNights, 0) }
    : null;
  if (!rows.length) return <p className="px-4 py-10 text-center text-sm text-muted-foreground">Chưa có doanh thu trong kỳ này</p>;
  return (
    <>
      <ul className="divide-y">
        {[...shown, ...(other ? [other] : [])].map((row) => {
          const part = share(row.revenue, total);
          return (
            <li key={row.key} className="px-4 py-2.5">
              <div className="flex items-center gap-2 text-sm">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: row.color }} aria-hidden />
                <span className="min-w-0 flex-1 truncate font-medium">{row.label}</span>
                <span className="shrink-0 tabular-nums">{formatVND(row.revenue)}</span>
              </div>
              <div className="mt-1.5 flex items-center gap-2 pl-4.5 text-xs text-muted-foreground">
                <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
                  <span className="block h-full rounded-full" style={{ width: `${part * 100}%`, background: row.color }} />
                </span>
                <span className="shrink-0 tabular-nums">{formatNumber(row.roomNights)} đêm · {formatPercent(part)}</span>
              </div>
            </li>
          );
        })}
      </ul>
      {other && <Button variant="ghost" className="rounded-none border-t" onClick={() => setExpanded(true)}>Xem đủ {rows.length} kênh</Button>}
    </>
  );
}

/** Từng tòa trong kỳ: công suất, doanh thu và tỉ trọng; kèm số phòng có khách hôm nay. Bấm để xem riêng tòa. */
export function PropertyShare({ rows, today, total, onSelect }: {
  rows: PropertyRevenue[];
  today: PropertyToday[];
  total: number;
  onSelect: (propertyId: string) => void;
}) {
  const now = new Map(today.map((p) => [p.propertyId, p]));
  const sort = useTableSort(rows, {
    'Tòa': (r) => r.label,
    'Công suất': (r) => r.occupancy,
    'Doanh thu': (r) => r.revenue,
  });
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {sort.header('Tòa', 'pl-4 text-left')}
          {sort.header('Công suất', 'text-right')}
          {sort.header('Doanh thu', 'pr-4 text-right')}
        </TableRow>
      </TableHeader>
      <TableBody>
        {sort.rows.map((row) => {
          const live = now.get(row.key);
          return (
            <TableRow key={row.key} className="cursor-pointer" onClick={() => onSelect(row.key)}>
              <TableCell className="py-2.5 pl-4 whitespace-normal">
                <button type="button" className="text-left font-medium wrap-anywhere hover:text-primary hover:underline"
                  onClick={(event) => { event.stopPropagation(); onSelect(row.key); }}>
                  {row.label}
                </button>
                {live && (
                  <div className="text-xs text-muted-foreground">
                    Có khách {live.inHouseCount}/{live.activeRoomCount}{live.leasesDue > 0 && ` · ${live.leasesDue} hợp đồng cần thu`}
                  </div>
                )}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {row.roomNightsAvailable > 0 ? formatPercent(row.occupancy) : '—'}
              </TableCell>
              <TableCell className="pr-4 text-right tabular-nums">
                {formatVND(row.revenue)}
                <div className="text-xs text-muted-foreground">{formatPercent(share(row.revenue, total))}</div>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
