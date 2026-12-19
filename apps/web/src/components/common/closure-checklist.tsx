import type { BookingDetail } from '@mestay/shared';
import { Check } from 'lucide-react';
import { errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import type { useSetClosure } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { ActionButton } from './action-button';
import { ChannelIcon } from './channel-icon';
import { FormError } from './form';

/** Nhắc khóa lịch trên các kênh khác mà phòng đang đăng bán. */
export function ClosureChecklist({ booking, disabled, setClosure }: {
  booking: BookingDetail;
  disabled: boolean;
  setClosure: ReturnType<typeof useSetClosure>;
}) {
  const pending = booking.closures.filter((c) => !c.closedAt).length;
  return (
    <div
      className={cn(
        'rounded-lg border p-3',
        pending ? 'border-amber-300 bg-amber-50' : 'border-emerald-200 bg-emerald-50',
      )}
    >
      <div className="mb-2 text-sm font-medium">
        {pending ? `Cần khóa lịch trên ${pending} kênh khác` : 'Đã khóa lịch trên mọi kênh khác'}
      </div>
      <div className="flex flex-wrap gap-2">
        {setClosure.error && <FormError message={errorMessage(setClosure.error)} />}
        {booking.closures.map((c) => (
          <ActionButton
            loading={setClosure.isPending && setClosure.variables.channelId === c.channel.id}
            key={c.channel.id}
            type="button"
            variant="outline"
            disabled={disabled || setClosure.isPending}
            onClick={() => setClosure.mutate({ id: booking.id, channelId: c.channel.id, closed: !c.closedAt })}
            title={
              c.closedAt
                ? `Đã khóa bởi ${c.closedByName ?? '—'} lúc ${formatDateTime(c.closedAt)}. Bấm để bỏ đánh dấu.`
                : 'Bấm khi đã khóa ngày trên kênh này'
            }
            className={cn(
              'h-auto min-h-9 max-w-full rounded-full bg-background max-md:min-h-11',
              c.closedAt ? 'border-emerald-300 text-emerald-700' : 'border-amber-300 text-amber-800',
            )}
          >
            <ChannelIcon channel={c.channel} />
            <span className="truncate">{c.channel.name}</span>
            {c.closedAt && <Check />}
          </ActionButton>
        ))}
      </div>
    </div>
  );
}
