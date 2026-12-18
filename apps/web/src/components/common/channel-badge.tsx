import type { ChannelRef } from '@mestay/shared';
import { ChannelIcon } from '@/components/common/channel-icon';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

/** Booking khóa phòng không có nguồn đặt. */
export function ChannelBadge({ channel, className }: { channel: ChannelRef | null; className?: string }) {
  if (!channel) return <Badge variant="secondary" className={className}>Khóa phòng</Badge>;
  return (
    <Badge variant="outline" className={cn('h-6 max-w-full gap-1.5 rounded-md bg-card', className)}>
      <span className="flex"><ChannelIcon channel={channel} size={15} /></span>
      <span className="truncate">{channel.name}</span>
    </Badge>
  );
}
