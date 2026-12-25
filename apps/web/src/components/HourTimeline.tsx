import { addDays, roomAccepts, type CalendarBooking, type CalendarProperty } from '@mestay/shared';
import { Clock } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChannelIcon } from '@/components/common/channel-icon';
import { formatShortDate, formatTime, formatTimeRange } from '@/lib/format';
import { featuresOf } from '@/lib/rental';
import { useIsMobile } from '@/lib/use-mobile';
import { cn } from '@/lib/utils';

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const pad = (n: number) => String(n).padStart(2, '0');

/** Phút tính từ 00:00 của `date` (có thể âm hoặc quá 1440 khi khác ngày). */
function minuteOf(date: string, local: string) {
  const day = local.slice(0, 10);
  const offset = day === date ? 0 : day < date ? -1440 : 1440;
  return offset + Number(local.slice(11, 13)) * 60 + Number(local.slice(14, 16));
}

/**
 * Lịch một ngày theo giờ cho các tòa bật thuê giờ: mỗi phòng một hàng, 24 cột giờ.
 * Thanh đậm là lượt thuê giờ, thanh nhạt là khách theo đêm hoặc khóa phòng, phần gạch chéo là thời gian dọn phòng.
 * Chạm vào ô giờ trống của phòng nhận thuê giờ để tạo lượt mới bắt đầu từ giờ đó.
 */
export function HourTimeline({ date, now, properties, bookings, onOpen, onCreate }: {
  date: string;
  /** Bây giờ theo giờ Việt Nam 'YYYY-MM-DDTHH:mm'. */
  now: string;
  properties: CalendarProperty[];
  bookings: CalendarBooking[];
  onOpen: (bookingId: string) => void;
  onCreate: (room: { propertyId: string; roomId: string; roomName: string }, startTime: string) => void;
}) {
  const isMobile = useIsMobile();
  const roomCol = isMobile ? 68 : 152;
  const viewport = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const observe = useCallback((node: HTMLDivElement | null) => {
    viewport.current = node;
    if (!node) return;
    const observer = new ResizeObserver(() => setWidth(node.clientWidth));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const hour = Math.max(isMobile ? 44 : 48, (width - roomCol) / 24);
  const today = now.slice(0, 10);
  const nowMinute = date === today ? minuteOf(date, now) : null;

  // Cuộn tới giờ hiện tại (hôm nay) hoặc 8 giờ sáng khi đổi ngày.
  useEffect(() => {
    const node = viewport.current;
    if (!node || !width) return;
    const focus = nowMinute === null ? 8 : Math.max(0, Math.floor(nowMinute / 60) - 1);
    node.scrollLeft = focus * hour;
    // Chỉ chạy khi đổi ngày hoặc đổi khổ màn hình, không chạy theo từng phút.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, width > 0, isMobile]);

  const dayStart = `${date}T00:00`;
  const dayEnd = `${addDays(date, 1)}T00:00`;
  const byRoom = useMemo(() => {
    const map = new Map<string, CalendarBooking[]>();
    for (const b of bookings) {
      if (!b.startsAt || !b.blockedUntil || b.startsAt >= dayEnd || b.blockedUntil <= dayStart) continue;
      map.set(b.roomId, [...(map.get(b.roomId) ?? []), b]);
    }
    return map;
  }, [bookings, dayStart, dayEnd]);

  return (
    <div ref={observe} role="region" aria-label={`Lịch theo giờ ngày ${formatShortDate(date)}`} tabIndex={0} data-no-pull
      className="min-h-0 flex-1 overflow-auto overscroll-contain">
      <div className="flex min-h-full flex-col" style={{ width: roomCol + 24 * hour }}>
        <div className="sticky top-0 z-20 flex border-b bg-card">
          <div className="sticky left-0 z-30 flex shrink-0 items-center justify-center border-r bg-card text-xs font-medium text-muted-foreground"
            style={{ width: roomCol }}>Phòng</div>
          {HOURS.map((h) => (
            <div key={h} style={{ width: hour }}
              className={cn('shrink-0 border-r border-border/60 py-2 text-center text-xs tabular-nums text-muted-foreground',
                nowMinute !== null && Math.floor(nowMinute / 60) === h && 'bg-primary/10 font-semibold text-primary')}>
              {pad(h)}:00
            </div>
          ))}
        </div>

        {properties.map((property) => (
          <div key={property.id}>
            <div className="flex border-b bg-muted">
              <div className="sticky left-0 z-10 bg-muted px-2 py-1.5 text-xs font-semibold tracking-wide whitespace-nowrap text-muted-foreground uppercase sm:px-3">
                {property.name}
                {property.readOnly && <span className="ml-1 font-normal normal-case">(chỉ xem)</span>}
                {property.hourly && (
                  <span className="ml-2 font-normal normal-case">Dọn phòng {property.hourly.turnoverMinutes} phút</span>
                )}
              </div>
            </div>
            {property.rooms.map((room) => {
              const accepts = !property.readOnly && roomAccepts(featuresOf(property), room.rentalMode, 'hourly');
              return (
                <div key={room.id} className="relative flex h-14 border-b border-border/60">
                  <div className="sticky left-0 z-10 flex shrink-0 items-center border-r bg-card px-2 sm:px-3" style={{ width: roomCol }}>
                    <span className="truncate text-sm font-medium">{room.name}</span>
                  </div>
                  {HOURS.map((h) => (
                    <button key={h} type="button" disabled={!accepts} style={{ width: hour }}
                      title={accepts ? `Tạo lượt thuê giờ phòng ${room.name} lúc ${pad(h)}:00` : 'Phòng không nhận thuê giờ'}
                      aria-label={accepts ? `Tạo lượt thuê giờ phòng ${room.name} lúc ${pad(h)}:00` : undefined}
                      onClick={() => onCreate({ propertyId: property.id, roomId: room.id, roomName: `${property.name} · ${room.name}` }, `${pad(h)}:00`)}
                      className={cn('shrink-0 border-r border-border/60 hover:bg-primary/10 disabled:cursor-default disabled:bg-muted/30 disabled:hover:bg-muted/30',
                        h % 6 === 0 && 'border-l-border')} />
                  ))}
                  {(byRoom.get(room.id) ?? []).map((b) => (
                    <TimelineBar key={b.id} booking={b} date={date} now={now} hour={hour} offset={roomCol} onClick={() => onOpen(b.id)} />
                  ))}
                  {nowMinute !== null && (
                    <span aria-hidden className="pointer-events-none absolute top-0 bottom-0 z-[6] w-0.5 bg-red-500"
                      style={{ left: roomCol + (nowMinute / 60) * hour }} />
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function TimelineBar({ booking, date, now, hour, offset, onClick }: {
  booking: CalendarBooking;
  date: string;
  now: string;
  hour: number;
  offset: number;
  onClick: () => void;
}) {
  const start = Math.max(minuteOf(date, booking.startsAt!), 0);
  const end = Math.min(minuteOf(date, booking.endsAt!), 1440);
  const until = Math.min(minuteOf(date, booking.blockedUntil!), 1440);
  const px = (minute: number) => (minute / 60) * hour;
  const hourly = booking.hourly ?? null;
  const block = booking.kind === 'block';
  const past = booking.endsAt! <= now;
  const label = block ? 'Khóa phòng' : booking.guestName || booking.channel?.name || 'Đặt phòng';
  const time = hourly ? formatTimeRange(hourly.start, hourly.end)
    : `${booking.startsAt!.slice(0, 10) === date ? `Nhận ${formatTime(booking.startsAt!)}` : ''}${booking.endsAt!.slice(0, 10) === date ? `Trả ${formatTime(booking.endsAt!)}` : ''}` || 'Cả ngày';
  const description = [hourly ? 'Thuê giờ' : booking.kind === 'monthly' ? 'Thuê tháng' : block ? null : 'Theo đêm',
    label, hourly?.combo, time, booking.channel?.name].filter(Boolean).join(' · ');
  const width = Math.max(px(end - start) - 2, 4);
  return (
    <>
      {until > end && (
        <span aria-hidden title="Dọn phòng"
          className="pointer-events-none absolute top-3 bottom-3 z-[4] rounded-r-md bg-[repeating-linear-gradient(45deg,var(--muted),var(--muted)_3px,var(--border)_3px,var(--border)_6px)]"
          style={{ left: offset + px(end), width: px(until - end) }} />
      )}
      {end > start && (
        <button type="button" onClick={onClick} title={description} aria-label={description}
          className={cn('absolute top-1.5 bottom-1.5 z-[5] flex items-center gap-1 overflow-clip rounded-md px-1.5 text-left text-xs focus-visible:outline-2 focus-visible:outline-primary',
            hourly
              ? past ? 'bg-muted font-medium text-foreground/60 ring-1 ring-inset ring-border' : 'bg-violet-600 font-semibold text-white ring-1 ring-inset ring-violet-700'
              : block ? 'border border-border bg-[repeating-linear-gradient(45deg,var(--muted),var(--muted)_5px,var(--card)_5px,var(--card)_10px)] text-foreground/60'
              : 'bg-blue-50 font-medium text-blue-950 ring-1 ring-inset ring-primary/35')}
          style={{ left: offset + px(start) + 1, width }}>
          {width >= 28 && (hourly ? <Clock className="size-3.5 shrink-0" aria-hidden />
            : booking.channel && <span className="grid size-4 shrink-0 place-items-center rounded bg-white"><ChannelIcon channel={booking.channel} size={12} /></span>)}
          {width >= 56 && (
            <span className="min-w-0 leading-tight">
              <span className="block truncate">{label}</span>
              {width >= 90 && <span className="block truncate text-[11px] opacity-80">{time}</span>}
            </span>
          )}
        </button>
      )}
    </>
  );
}
