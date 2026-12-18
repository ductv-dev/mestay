import {
  BOOKING_STATUSES,
  endOfMonth,
  startOfMonth,
  STATUS_LABELS,
  todayIso,
} from '@mestay/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { BookingDialog } from '@/components/BookingDialog';
import { Badge, ChannelBadge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/form';
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, Table } from '@/components/ui/misc';
import { formatDate, formatVND } from '@/lib/format';
import { useBookings, useChannels, useProperties } from '@/lib/queries';

export function BookingsPage() {
  const today = todayIso();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [propertyId, setPropertyId] = useState('');
  const [status, setStatus] = useState('');
  const [channelId, setChannelId] = useState('');
  const [q, setQ] = useState('');
  const [dialog, setDialog] = useState<{ bookingId: string | null } | null>(null);

  const from = startOfMonth(`${month}-01`);
  const to = endOfMonth(from);
  const { data = [], isLoading, error } = useBookings({ from, to, propertyId, status, channelId, q: q.trim() || undefined });
  const { data: properties = [] } = useProperties();
  const { data: channels = [] } = useChannels();

  const active = data.filter((b) => b.status !== 'cancelled' && b.status !== 'no_show' && b.kind === 'reservation');
  const total = active.reduce((s, b) => s + b.totalAmount, 0);
  const unpaid = active.reduce((s, b) => s + Math.max(b.totalAmount - b.paidAmount, 0), 0);

  return (
    <>
      <PageHeader
        title="Booking"
        description="Booking có ngày lưu trú nằm trong tháng đã chọn."
        actions={
          <Button onClick={() => setDialog({ bookingId: null })}>
            <Plus className="size-4" /> Tạo booking
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <Input type="month" className="w-auto" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        <Select className="w-auto" value={propertyId} onChange={(e) => setPropertyId(e.target.value)}>
          <option value="">Tất cả tòa</option>
          {properties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
        <Select className="w-auto" value={channelId} onChange={(e) => setChannelId(e.target.value)}>
          <option value="">Mọi kênh</option>
          {channels
            .filter((c) => c.enabled)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
        </Select>
        <Select className="w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Mọi trạng thái</option>
          {BOOKING_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </Select>
        <Input className="w-64" placeholder="Tìm tên khách, SĐT, mã đặt phòng…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {error ? (
        <ErrorBlock error={error} />
      ) : isLoading ? (
        <LoadingBlock />
      ) : (
        <Card>
          <div className="flex flex-wrap gap-x-6 gap-y-1 border-b border-slate-100 px-4 py-3 text-sm text-slate-600">
            <span>
              <b className="text-slate-900">{active.length}</b> booking
            </span>
            <span>
              Tổng tiền <b className="text-slate-900">{formatVND(total)}</b>
            </span>
            <span>
              Còn phải thu <b className="text-slate-900">{formatVND(unpaid)}</b>
            </span>
          </div>
          {data.length === 0 ? (
            <EmptyState title="Không có booking" description="Thử đổi tháng hoặc bộ lọc." />
          ) : (
            <Table>
              <thead>
                <tr>
                  <th>Đến → Đi</th>
                  <th>Phòng</th>
                  <th>Khách</th>
                  <th>Kênh</th>
                  <th>Trạng thái</th>
                  <th className="text-right">Tổng tiền</th>
                  <th className="text-right">Còn thu</th>
                </tr>
              </thead>
              <tbody>
                {data.map((b) => (
                  <tr key={b.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setDialog({ bookingId: b.id })}>
                    <td className="whitespace-nowrap">
                      {formatDate(b.checkIn)} → {formatDate(b.checkOut)}
                      <div className="text-xs text-slate-500">{b.nights} đêm</div>
                    </td>
                    <td>
                      <div className="font-medium">{b.roomName}</div>
                      <div className="text-xs text-slate-500">{b.propertyName}</div>
                    </td>
                    <td>
                      {b.kind === 'block' ? (
                        <Badge>Khóa phòng</Badge>
                      ) : (
                        <>
                          <div>{b.guestName ?? <span className="text-amber-700">Chưa có tên</span>}</div>
                          <div className="text-xs text-slate-500">{b.guestPhone}</div>
                        </>
                      )}
                    </td>
                    <td>
                      {b.channel ? <ChannelBadge channel={b.channel} /> : '—'}
                      {b.externalRef && <div className="mt-0.5 font-mono text-xs text-slate-500">{b.externalRef}</div>}
                    </td>
                    <td>
                      <StatusBadge status={b.status} />
                    </td>
                    <td className="text-right tabular-nums">
                      {b.kind === 'block' ? '—' : b.totalAmount ? formatVND(b.totalAmount) : <span className="text-amber-700">Chưa nhập</span>}
                    </td>
                    <td className="text-right tabular-nums">{b.kind === 'block' ? '—' : formatVND(Math.max(b.totalAmount - b.paidAmount, 0))}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      )}
      <BookingDialog open={!!dialog} bookingId={dialog?.bookingId} onClose={() => setDialog(null)} />
    </>
  );
}
