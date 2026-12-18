import { endOfMonth, startOfMonth, todayIso, type Booking } from '@mestay/shared';
import { AlertTriangle, Check } from 'lucide-react';
import { useState } from 'react';
import { BookingDialog } from '@/components/BookingDialog';
import { ChannelBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, StatCard } from '@/components/ui/card';
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, Table } from '@/components/ui/misc';
import { useUser } from '@/lib/auth';
import { formatDate, formatDateTime, formatPercent, formatVND } from '@/lib/format';
import { useConflicts, useResolveConflict, useRevenue, useToday } from '@/lib/queries';

export function DashboardPage() {
  const user = useUser();
  const today = todayIso();
  const { data, isLoading, error } = useToday();
  const { data: conflicts = [] } = useConflicts();
  const { data: month } = useRevenue(startOfMonth(today), endOfMonth(today));
  const resolve = useResolveConflict();
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <>
      <PageHeader title={`Xin chào, ${user.fullName}`} description={`Hôm nay ${formatDate(today)}`} />
      {error ? (
        <ErrorBlock error={error} />
      ) : isLoading || !data ? (
        <LoadingBlock />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <StatCard label="Khách đến hôm nay" value={data.arrivals.length} />
            <StatCard label="Khách trả phòng hôm nay" value={data.departures.length} />
            <StatCard
              label="Còn phải thu (khách đang ở)"
              value={formatVND(data.outstandingAmount)}
            />
            <StatCard
              label="Phòng đang có khách"
              value={`${data.inHouseCount} / ${data.activeRoomCount}`}
              hint={data.activeRoomCount ? `Công suất ${formatPercent(data.inHouseCount / data.activeRoomCount)}` : undefined}
            />
            <StatCard
              label="Doanh thu tháng này"
              value={month ? formatVND(month.totalRevenue) : '—'}
              hint={month ? `Công suất ${formatPercent(month.occupancy)} · ADR ${formatVND(month.adr)}` : undefined}
            />
          </div>

          {data.pendingClosures.length > 0 && (
            <Card className="border-amber-300">
              <CardHeader
                title={
                  <span className="flex items-center gap-2 text-amber-800">
                    <AlertTriangle className="size-4" /> {data.pendingClosures.length} booking chưa khóa lịch trên kênh khác
                  </span>
                }
                description="Khóa ngày trên các kênh còn lại để tránh khách khác đặt trùng, rồi đánh dấu trong booking."
              />
              <BookingTable bookings={data.pendingClosures} onOpen={setOpenId} showDates />
            </Card>
          )}

          {conflicts.length > 0 && (
            <Card className="border-red-200">
              <CardHeader
                title={
                  <span className="flex items-center gap-2 text-red-700">
                    <AlertTriangle className="size-4" /> {conflicts.length} cảnh báo trùng phòng
                  </span>
                }
                description="Booking từ OTA rơi vào phòng đã có khách. Đổi phòng cho khách hoặc liên hệ kênh bán, rồi bấm Đã xử lý."
              />
              <Table>
                <thead>
                  <tr>
                    <th>Tòa / phòng</th>
                    <th>Kênh</th>
                    <th>Ngày</th>
                    <th>Phát hiện</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {conflicts.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <div className="font-medium">{c.propertyName}</div>
                        <div className="text-slate-500">Phòng {c.roomName}</div>
                      </td>
                      <td>
                        <ChannelBadge channel={c.channel} />
                        {c.summary && <div className="text-xs text-slate-500">{c.summary}</div>}
                      </td>
                      <td className="whitespace-nowrap">
                        {formatDate(c.checkIn)} → {formatDate(c.checkOut)}
                      </td>
                      <td className="whitespace-nowrap text-slate-500">{formatDateTime(c.detectedAt)}</td>
                      <td className="text-right whitespace-nowrap">
                        {c.conflictingBookingId && (
                          <Button size="sm" variant="ghost" onClick={() => setOpenId(c.conflictingBookingId)}>
                            Xem booking trùng
                          </Button>
                        )}
                        <Button size="sm" variant="secondary" onClick={() => resolve.mutate(c.id)} disabled={resolve.isPending}>
                          <Check className="size-3.5" /> Đã xử lý
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card>
          )}

          <div className="grid gap-6 xl:grid-cols-2">
            <BookingList title="Khách đến hôm nay" bookings={data.arrivals} onOpen={setOpenId} />
            <BookingList title="Khách trả phòng hôm nay" bookings={data.departures} onOpen={setOpenId} />
          </div>
        </div>
      )}
      <BookingDialog open={!!openId} bookingId={openId} onClose={() => setOpenId(null)} />
    </>
  );
}

function BookingList({ title, bookings, onOpen }: { title: string; bookings: Booking[]; onOpen: (id: string) => void }) {
  return (
    <Card>
      <CardHeader title={title} />
      {bookings.length === 0 ? <EmptyState title="Không có" /> : <BookingTable bookings={bookings} onOpen={onOpen} />}
    </Card>
  );
}

function BookingTable({
  bookings,
  onOpen,
  showDates,
}: {
  bookings: Booking[];
  onOpen: (id: string) => void;
  showDates?: boolean;
}) {
  return (
        <Table>
          <thead>
            <tr>
              {showDates && <th>Đến → Đi</th>}
              <th>Phòng</th>
              <th>Khách</th>
              <th>Kênh</th>
              <th className="text-right">Còn thu</th>
            </tr>
          </thead>
          <tbody>
            {bookings.map((b) => (
              <tr key={b.id} className="cursor-pointer hover:bg-slate-50" onClick={() => onOpen(b.id)}>
                {showDates && (
                  <td className="whitespace-nowrap">
                    {formatDate(b.checkIn)} → {formatDate(b.checkOut)}
                  </td>
                )}
                <td>
                  <div className="font-medium">{b.roomName}</div>
                  <div className="text-xs text-slate-500">{b.propertyName}</div>
                </td>
                <td>
                  <div>
                    {b.kind === 'block' ? 'Khóa phòng' : (b.guestName ?? <span className="text-slate-400">Chưa có tên</span>)}
                  </div>
                  <div className="text-xs text-slate-500">{b.guestPhone}</div>
                </td>
                <td>
                  {b.channel ? <ChannelBadge channel={b.channel} /> : '—'}
                </td>
                <td className="text-right tabular-nums">{formatVND(Math.max(b.totalAmount - b.paidAmount, 0))}</td>
              </tr>
            ))}
          </tbody>
        </Table>
  );
}
