import type { DeletedBooking } from '@mestay/shared';
import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { BookingDialog } from '@/components/BookingDialog';
import { BookingList } from '@/components/BookingList';
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader } from '@/components/common/page';
import { ActionButton } from '@/components/common/action-button';
import { Card } from '@/components/ui/card';
import { errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useDeletedBookings, useRestoreBooking } from '@/lib/queries';

/** Chủ đầu tư xem lại booking nhân viên đã xóa và khôi phục khi cần. */
export function DeletedBookingsPage() {
  const { data = [], isLoading, error } = useDeletedBookings();
  const restore = useRestoreBooking();
  const [openId, setOpenId] = useState<string | null>(null);

  const onRestore = (id: string) =>
    restore.mutate(id, {
      onSuccess: () => toast.success('Đã khôi phục booking'),
      onError: (err) => toast.error(errorMessage(err)),
    });

  return (
    <>
      <PageHeader
        title="Booking đã xóa"
        description="Booking bị xóa không còn trên lịch và báo cáo. Khôi phục được nếu phòng vẫn còn trống trong những ngày đó."
      />
      {error ? (
        <ErrorBlock error={error} />
      ) : isLoading ? (
        <LoadingBlock />
      ) : (
        <Card className="gap-0 py-0">
          {data.length === 0 ? (
            <EmptyState title="Chưa có booking nào bị xóa" />
          ) : (
            <BookingList
              disabled={restore.isPending}
              bookings={data}
              onOpen={setOpenId}
              extra={{
                header: 'Đã xóa',
                render: (b) => {
                  const d = b as DeletedBooking;
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Xóa lúc {formatDateTime(d.deletedAt)}
                        {d.deletedByName ? ` bởi ${d.deletedByName}` : ''}
                        {d.deleteReason ? ` · ${d.deleteReason}` : ''}
                      </span>
                      <ActionButton
                        loading={restore.isPending && restore.variables === d.id}
                        size="sm"
                        variant="outline"
                        disabled={restore.isPending}
                        onClick={(e) => {
                          e.stopPropagation();
                          onRestore(d.id);
                        }}
                      >
                        <RotateCcw /> Khôi phục
                      </ActionButton>
                    </div>
                  );
                },
              }}
            />
          )}
        </Card>
      )}
      <BookingDialog open={!!openId} bookingId={openId} onClose={() => setOpenId(null)} />
    </>
  );
}
