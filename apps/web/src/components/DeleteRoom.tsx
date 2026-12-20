import { roomDeleteSchema, type RoomDeleteInput, type RoomDeletionCheck, type RoomDetail } from '@mestay/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { BookingDialog } from '@/components/BookingDialog';
import { AppDialog } from '@/components/common/app-dialog';
import { FormError } from '@/components/common/form';
import { ErrorBlock, LoadingBlock } from '@/components/common/page';
import { ActionButton } from '@/components/common/action-button';
import { Button } from '@/components/ui/button';
import { api, ApiError, errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { keys } from '@/lib/queries';
import { useActionMutation } from '@/lib/use-action-mutation';

export function DeleteRoom({ room, disabled }: { room: RoomDetail; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t pt-5">
      <Button
        variant="destructive"
        className="min-h-11 w-full sm:w-auto"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <Trash2 /> Xóa phòng
      </Button>
      {open && <DeleteRoomDialog room={room} onClose={() => setOpen(false)} />}
    </div>
  );
}

export function DeleteRoomDialog({ room, onClose }: {
  room: Pick<RoomDetail, 'id' | 'propertyId' | 'propertyName' | 'name'>;
  onClose: () => void;
}) {
  const [bookingId, setBookingId] = useState<string | null>(null);
  const navigate = useNavigate();
  const client = useQueryClient();
  const check = useQuery({
    queryKey: keys.roomDeletion(room.id),
    queryFn: () => api<RoomDeletionCheck>(`/rooms/${room.id}/deletion`),
    enabled: !bookingId,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const remove = useActionMutation({
    mutationFn: (mode: RoomDeleteInput['mode']) =>
      api<void>(`/rooms/${room.id}`, { method: 'DELETE', body: roomDeleteSchema.parse({ mode }) }),
    onSuccess: (_, mode) => {
      // Không hiện lại dòng phòng cũ trong lúc quay về màn hình tòa.
      for (const queryKey of [keys.property(room.propertyId), keys.roomOptions, keys.calendar]) {
        client.removeQueries({ queryKey, type: 'inactive' });
      }
      for (const queryKey of [keys.properties, keys.roomOptions, keys.calendar, keys.reports, keys.conflicts, keys.bookings, keys.leases]) {
        void client.invalidateQueries({ queryKey });
      }
      client.removeQueries({ queryKey: keys.room(room.id), exact: true });
      toast.success(mode === 'archive' ? 'Đã xóa phòng và giữ lịch sử booking.' : 'Đã xóa vĩnh viễn phòng.');
      onClose();
      navigate(`/properties/${room.propertyId}`, { replace: true });
    },
    onError: (error) => {
      if (error instanceof ApiError && (error.status === 409 || error.outcomeUnknown)) void check.refetch();
    },
  });

  if (bookingId) {
    return <BookingDialog open bookingId={bookingId} onClose={() => setBookingId(null)} />;
  }

  const mode = check.data?.mode;
  const canDelete = check.isSuccess && (mode === 'permanent' || mode === 'archive');
  return (
    <AppDialog
      open
      busy={remove.isPending}
      onClose={onClose}
      title={mode === 'blocked' ? 'Chưa thể xóa phòng' : 'Xác nhận xóa phòng'}
      description={`Phòng ${room.name} · ${room.propertyName}`}
      footer={
        <>
          <Button variant="outline" disabled={remove.isPending} onClick={onClose}>
            {canDelete ? 'Hủy' : 'Đóng'}
          </Button>
          {canDelete && (
            <ActionButton
              loading={remove.isPending}
              variant="destructive"
              disabled={check.isFetching}
              onClick={() => remove.mutate(mode)}
            >
              <Trash2 />
              {remove.isPending ? 'Đang xóa…' : mode === 'permanent' ? 'Xóa vĩnh viễn' : 'Xóa phòng'}
            </ActionButton>
          )}
        </>
      }
    >
      <div className="space-y-4 text-sm leading-relaxed">
        {check.error ? (
          <>
            <ErrorBlock error={check.error} />
            <ActionButton loading={check.isFetching} variant="outline" onClick={() => void check.refetch()}>Thử lại</ActionButton>
          </>
        ) : !check.data ? (
          <LoadingBlock />
        ) : mode === 'blocked' ? (
          <>
            <p>Phòng còn lịch đang diễn ra hoặc sắp tới. Chọn từng mục để xem và xử lý trước khi xóa phòng.</p>
            <ul className="divide-y rounded-xl border">
              {check.data.bookings.map((booking) => (
                <li key={booking.id}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 p-3 text-left hover:bg-muted"
                    onClick={() => { remove.reset(); setBookingId(booking.id); }}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium wrap-anywhere">
                        {booking.kind === 'block' ? 'Khóa phòng' : booking.guestName || 'Đặt phòng'}
                      </span>
                      <span className="text-muted-foreground">
                        {formatDate(booking.checkIn)} – {formatDate(booking.checkOut)}
                      </span>
                    </span>
                    <ChevronRight className="size-4 shrink-0" />
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : mode === 'permanent' ? (
          <p>Phòng chưa từng có booking. Phòng và các liên kết kênh sẽ bị xóa vĩnh viễn. Bạn không thể hoàn tác thao tác này.</p>
        ) : (
          <p>Phòng sẽ được gỡ khỏi danh sách và lịch đặt phòng. Lịch sử booking và doanh thu vẫn được giữ. Bạn không thể mở lại phòng đã xóa.</p>
        )}
        {canDelete && <p className="text-muted-foreground">Nếu chỉ muốn tạm dừng nhận khách, hãy chọn Ngừng trong danh sách phòng.</p>}
        {remove.error && <FormError message={errorMessage(remove.error)} />}
      </div>
    </AppDialog>
  );
}
