import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { BookingDialog } from '@/components/BookingDialog';
import { ChannelBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormError } from '@/components/ui/form';
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, Table } from '@/components/ui/misc';
import { errorMessage } from '@/lib/api';
import { formatDate, formatDateTime, formatVND } from '@/lib/format';
import { useDeletedBookings, useRestoreBooking } from '@/lib/queries';

/** Chủ đầu tư xem lại booking nhân viên đã xóa và khôi phục khi cần. */
export function DeletedBookingsPage() {
  const { data = [], isLoading, error } = useDeletedBookings();
  const restore = useRestoreBooking();
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <>
      <PageHeader
        title="Booking đã xóa"
        description="Booking bị xóa không còn trên lịch và báo cáo. Khôi phục được nếu phòng vẫn còn trống trong những ngày đó."
      />
      <FormError message={restore.error ? errorMessage(restore.error) : null} />
      {error ? (
        <ErrorBlock error={error} />
      ) : isLoading ? (
        <LoadingBlock />
      ) : (
        <Card className="mt-2">
          {data.length === 0 ? (
            <EmptyState title="Chưa có booking nào bị xóa" />
          ) : (
            <Table>
              <thead>
                <tr>
                  <th>Đã xóa</th>
                  <th>Đến → Đi</th>
                  <th>Phòng</th>
                  <th>Khách</th>
                  <th>Kênh</th>
                  <th className="text-right">Tổng tiền</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.map((b) => (
                  <tr key={b.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setOpenId(b.id)}>
                    <td>
                      <div className="whitespace-nowrap">{formatDateTime(b.deletedAt)}</div>
                      <div className="text-xs text-slate-500">
                        {b.deletedByName}
                        {b.deleteReason ? ` · ${b.deleteReason}` : ''}
                      </div>
                    </td>
                    <td className="whitespace-nowrap">
                      {formatDate(b.checkIn)} → {formatDate(b.checkOut)}
                    </td>
                    <td>
                      <div className="font-medium">{b.roomName}</div>
                      <div className="text-xs text-slate-500">{b.propertyName}</div>
                    </td>
                    <td>{b.kind === 'block' ? 'Khóa phòng' : b.guestName}</td>
                    <td>{b.channel ? <ChannelBadge channel={b.channel} /> : '—'}</td>
                    <td className="text-right tabular-nums">{b.kind === 'block' ? '—' : formatVND(b.totalAmount)}</td>
                    <td className="text-right">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={restore.isPending}
                        onClick={(e) => {
                          e.stopPropagation();
                          restore.mutate(b.id);
                        }}
                      >
                        <RotateCcw className="size-3.5" /> Khôi phục
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      )}
      <BookingDialog open={!!openId} bookingId={openId} onClose={() => setOpenId(null)} />
    </>
  );
}
