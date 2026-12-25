import { stayGrid } from '@/components/common/list-view';
import { useIsMobile } from '@/lib/use-mobile';
import { useTableSort } from '@/components/common/table-sort';
import type { Booking } from '@mestay/shared';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDate, formatTimeRange, formatVND } from '@/lib/format';
import { ChannelBadge } from './common/channel-badge';

const guest = (b: Booking) =>
  b.kind === 'block' ? (
    <Badge variant="secondary">Khóa phòng</Badge>
  ) : (
    (b.guestName ?? <span className="text-amber-700">Chưa có tên</span>)
  );

const amount = (b: Booking) =>
  b.kind === 'monthly' ? <Badge variant="secondary">Thuê tháng</Badge> :
  b.kind === 'block' ? '—' : b.totalAmount ? formatVND(b.totalAmount) : <span className="text-amber-700">Chưa nhập</span>;

/**
 * Booking dạng lưới hoặc danh sách thu gọn trên điện thoại.
 * `extra` thêm một cột/dòng tùy trang (vd: người xóa).
 */
export function BookingList({
  bookings,
  onOpen,
  extra,
  disabled = false,
  grid = false,
}: {
  bookings: Booking[];
  onOpen: (id: string) => void;
  disabled?: boolean;
  grid?: boolean;
  extra?: { header: string; render: (b: Booking) => ReactNode };
}) {
  const mobile = useIsMobile();
  const sort = useTableSort(bookings, {
    'Đến': (r) => r.checkIn,
    'Đi': (r) => r.checkOut,
    'Phòng': (r) => r.roomName,
    'Khách': (r) => r.guestName,
    'Kênh': (r) => r.channel?.name,
    'Tổng tiền': (r) => r.totalAmount,
  });
  if (grid || mobile) return (
    <>
      {sort.picker('mx-4 my-2 max-w-[calc(100%-2rem)]')}
      <ul className={grid ? stayGrid : 'divide-y'}>
        {sort.rows.map((b) => (
          <li key={b.id} className="flex min-w-0 flex-col">
            <button disabled={disabled} type="button" className="flex w-full flex-1 flex-col gap-2 rounded-xl px-4 py-3 text-left active:bg-muted" onClick={() => onOpen(b.id)}>
              <div className={grid ? 'flex flex-wrap items-start justify-between gap-2' : 'flex items-start justify-between gap-2'}>
                <div className={grid ? 'min-w-0 flex-[1_1_8rem]' : 'min-w-0 flex-1'}>
                  {grid && <p className="text-lg font-bold text-primary wrap-anywhere">{b.roomName}</p>}
                  <div className={grid ? 'font-medium wrap-anywhere' : 'truncate font-medium'}>{guest(b)}</div>
                  {grid && b.guestPhone && <p className="text-xs text-muted-foreground wrap-anywhere">{b.guestPhone}</p>}
                  <div className="text-sm text-muted-foreground wrap-anywhere">
                    {!grid && `Phòng ${b.roomName} · `}{b.propertyName}
                  </div>
                </div>
                <div className="shrink-0 text-right text-sm font-medium tabular-nums">{amount(b)}</div>
              </div>
              <div className={grid ? 'mt-auto flex flex-wrap items-center gap-2 border-t pt-2 text-sm' : 'flex flex-wrap items-center gap-2 text-sm'}>
                {b.hourly ? <>
                  <span className="tabular-nums">{formatDate(b.checkIn)} · {formatTimeRange(b.hourly.start, b.hourly.end)}</span>
                  <span className="text-muted-foreground">({b.hourly.combo ?? 'Thuê giờ'})</span>
                </> : <>
                  <span className="tabular-nums">
                    {formatDate(b.checkIn)} → {formatDate(b.checkOut)}
                  </span>
                  <span className="text-muted-foreground">({b.nights} đêm)</span>
                </>}
                {b.channel && <ChannelBadge channel={b.channel} />}
                {grid && b.externalRef && <span className="font-mono text-xs text-muted-foreground wrap-anywhere">{b.externalRef}</span>}
              </div>
            </button>
            {extra && <div className="px-4 pb-3 text-xs text-muted-foreground">{extra.render(b)}</div>}
          </li>
        ))}
      </ul>
    </>
  );

  return (
    <Table>
      <TableHeader>
        <TableRow>
          {sort.header('Đến', 'pl-4')}
          {sort.header('Đi')}
          {sort.header('Phòng')}
          {sort.header('Khách')}
          {sort.header('Kênh')}
          {extra && <TableHead>{extra.header}</TableHead>}
          {sort.header('Tổng tiền', 'pr-4 text-right')}
        </TableRow>
      </TableHeader>
      <TableBody>
        {sort.rows.map((b) => (
          <TableRow key={b.id} className={disabled ? undefined : 'cursor-pointer'} onClick={() => !disabled && onOpen(b.id)}>
            <TableCell className="pl-4">
              {formatDate(b.checkIn)}
              <div className="text-xs text-muted-foreground">
                {b.hourly ? formatTimeRange(b.hourly.start, b.hourly.end) : `${b.nights} đêm`}
              </div>
            </TableCell>
            <TableCell>
              {b.hourly ? <span className="text-muted-foreground">{b.hourly.combo ?? 'Thuê giờ'}</span> : formatDate(b.checkOut)}
            </TableCell>
            <TableCell>
              <div className="font-medium">{b.roomName}</div>
              <div className="text-xs text-muted-foreground">{b.propertyName}</div>
            </TableCell>
            <TableCell>
              <div>{guest(b)}</div>
              {b.guestPhone && <div className="text-xs text-muted-foreground">{b.guestPhone}</div>}
            </TableCell>
            <TableCell>
              {b.channel ? <ChannelBadge channel={b.channel} /> : '—'}
              {b.externalRef && <div className="mt-0.5 font-mono text-xs text-muted-foreground">{b.externalRef}</div>}
            </TableCell>
            {extra && <TableCell className="whitespace-normal">{extra.render(b)}</TableCell>}
            <TableCell className="pr-4 text-right tabular-nums">{amount(b)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
