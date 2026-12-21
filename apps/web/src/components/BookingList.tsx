import { useTableSort } from '@/components/common/table-sort';
import type { Booking } from '@mestay/shared';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDate, formatVND } from '@/lib/format';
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
 * Danh sách booking: bảng trên máy tính, thẻ trên điện thoại.
 * `extra` thêm một cột/dòng tùy trang (vd: người xóa).
 */
export function BookingList({
  bookings,
  onOpen,
  extra,
  disabled = false,
}: {
  bookings: Booking[];
  onOpen: (id: string) => void;
  disabled?: boolean;
  extra?: { header: string; render: (b: Booking) => ReactNode };
}) {
  const sort = useTableSort(bookings, {
    'Đến': (r) => r.checkIn,
    'Đi': (r) => r.checkOut,
    'Phòng': (r) => r.roomName,
    'Khách': (r) => r.guestName,
    'Kênh': (r) => r.channel?.name,
    'Tổng tiền': (r) => r.totalAmount,
  });
  return (
    <>
      {sort.picker('mx-4 my-2 md:hidden')}
      <ul className="divide-y md:hidden">
        {sort.rows.map((b) => (
          <li key={b.id}>
            <button disabled={disabled} type="button" className="w-full px-4 py-3 text-left active:bg-muted" onClick={() => onOpen(b.id)}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate font-medium">{guest(b)}</div>
                  <div className="text-sm text-muted-foreground">
                    Phòng {b.roomName} · {b.propertyName}
                  </div>
                </div>
                <div className="shrink-0 text-right text-sm font-medium tabular-nums">{amount(b)}</div>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm">
                <span className="tabular-nums">
                  {formatDate(b.checkIn)} → {formatDate(b.checkOut)}
                </span>
                <span className="text-muted-foreground">({b.nights} đêm)</span>
                {b.channel && <ChannelBadge channel={b.channel} />}
              </div>
            </button>
            {extra && <div className="px-4 pb-3 text-xs text-muted-foreground">{extra.render(b)}</div>}
          </li>
        ))}
      </ul>

      {/* Máy tính */}
      <Table className="hidden md:table">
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
                <div className="text-xs text-muted-foreground">{b.nights} đêm</div>
              </TableCell>
              <TableCell>{formatDate(b.checkOut)}</TableCell>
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
    </>
  );
}
