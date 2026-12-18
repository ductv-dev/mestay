import type { ChannelRef } from '@mestay/shared';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

/** Kênh bán: chấm màu theo cấu hình kênh + tên kênh. Không có kênh = khóa phòng. */
export function ChannelBadge({ channel, className }: { channel: ChannelRef | null; className?: string }) {
  if (!channel) return <Badge variant="secondary" className={className}>Khóa phòng</Badge>;
  return (
    <Badge variant="outline" className={cn('gap-1.5 font-normal', className)}>
      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: channel.color }} />
      {channel.name}
    </Badge>
  );
}
