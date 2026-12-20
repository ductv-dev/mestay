import { addDays, diffDays, isValidIsoDate, type CalendarBooking } from '@mestay/shared';
import { CalendarDays, ChevronLeft, ChevronRight, LockKeyhole, Plus } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { BookingDialog, type BookingDefaults } from '@/components/BookingDialog';
import { LeaseEditor } from '@/components/LeaseForms';
import { AppDialog } from '@/components/common/app-dialog';
import { ChannelIcon } from '@/components/common/channel-icon';
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/common/page';
import { SyncStatus } from '@/components/common/sync-status';
import { Button } from '@/components/ui/button';
import { ButtonGroup } from '@/components/ui/button-group';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { bookingPhase, calendarRange } from '@/lib/calendar';
import { formatDate, formatShortDate, isWeekend, weekday } from '@/lib/format';
import { useCalendar, useProperties } from '@/lib/queries';
import { useTodayIso } from '@/lib/sync';
import { useIsMobile } from '@/lib/use-mobile';
import { cn } from '@/lib/utils';

export function CalendarPage() {
  const today = useTodayIso();
  const isMobile = useIsMobile();
  const [selectedFrom, setFrom] = useState('');
  const from = selectedFrom || today;
  const [days, setDays] = useState(isMobile ? 14 : 21);
  const [propertyId, setPropertyId] = useState('');
  const { dates, queryFrom, to } = useMemo(() => calendarRange(from, days), [from, days]);
  const sync = useCalendar(queryFrom, to, propertyId || undefined);
  const { data, isLoading, error } = sync;
  const { data: properties = [] } = useProperties();
  const [dialog, setDialog] = useState<{ bookingId?: string; defaults?: BookingDefaults } | null>(null);
  const [lease, setLease] = useState<BookingDefaults | null>(null);
  const [choice, setChoice] = useState<{ checkIn: string; roomId?: string; roomName?: string } | null>(null);

  // Khi đủ rộng, chia đều phần trống cho các cột ngày. Màn hình hẹp vẫn cuộn ngang.
  const viewport = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const observeViewport = useCallback((node: HTMLDivElement | null) => {
    viewport.current = node;
    if (!node) return;
    const observer = new ResizeObserver(() => setWidth(node.clientWidth));
    observer.observe(node);
    return () => {
      observer.disconnect();
      viewport.current = null;
    };
  }, []);
  const roomCol = isMobile ? 68 : 152;
  const cell = Math.max(isMobile ? 56 : 64, (width - roomCol) / days);

  const byRoom = useMemo(() => {
    const map = new Map<string, CalendarBooking[]>();
    for (const b of data?.bookings ?? []) {
      const list = map.get(b.roomId) ?? [];
      list.push(b);
      map.set(b.roomId, list);
    }
    return map;
  }, [data]);

  const step = isMobile ? 3 : 7;

  function changeStart(date: string) {
    if (date && !isValidIsoDate(date)) return;
    setFrom(date);
    if (viewport.current) viewport.current.scrollLeft = 0;
  }

  return (
    <div className="flex h-full flex-col gap-2 lg:gap-3">
      <div className="flex shrink-0 items-center gap-2">
        <h1 className="mr-auto shrink-0 text-lg font-semibold tracking-tight sm:text-xl">Lịch phòng</h1>
        <SyncStatus query={sync} compact />
        <Button
          size={isMobile ? 'icon-lg' : 'lg'}
          className="max-md:size-11"
          onClick={() => setChoice({ checkIn: from })}
          disabled={isLoading || !data?.properties.some((property) => !property.readOnly && property.rooms.length)}
          aria-label="Tạo booking"
        >
          <Plus className="max-md:size-5" /> {!isMobile && 'Tạo booking'}
        </Button>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <div className="flex w-full items-center gap-2 min-[560px]:w-auto">
          <ButtonGroup className="min-w-0 flex-1 [&>button]:max-md:size-11">
            <Button variant="outline" size="icon-lg" disabled={isLoading} onClick={() => changeStart(addDays(from, -step))} aria-label="Lùi">
              <ChevronLeft />
            </Button>
            <label className="relative flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 border bg-card text-sm font-medium focus-within:ring-2 focus-within:ring-ring md:h-9 min-[560px]:min-w-32 md:min-w-36">
              <CalendarDays className="size-4 shrink-0 text-primary" aria-hidden />
              {formatDate(from)}
              <Input
                type="date"
                aria-label="Ngày bắt đầu"
                className="absolute inset-0 h-full cursor-pointer border-0 opacity-0 focus-visible:bg-card focus-visible:opacity-100 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:size-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0"
                value={from}
                onChange={(e) => changeStart(e.target.value)}
              />
            </label>
            <Button variant="outline" size="icon-lg" disabled={isLoading} onClick={() => changeStart(addDays(from, step))} aria-label="Tới">
              <ChevronRight />
            </Button>
          </ButtonGroup>
          <Button variant="outline" size="lg" className="max-md:h-11" disabled={isLoading} onClick={() => changeStart('')}>
            Hôm nay
          </Button>
        </div>
        <NativeSelect
          className="flex-1 md:max-w-72 [&>select]:bg-card md:[&>select]:h-9"
          value={propertyId}
          onChange={(e) => setPropertyId(e.target.value)}
          aria-label="Tòa"
        >
          <NativeSelectOption value="">Tất cả tòa</NativeSelectOption>
          {properties.filter((property) => property.isActive).map((p) => (
            <NativeSelectOption key={p.id} value={p.id}>
              {p.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect
          className="shrink-0 [&>select]:bg-card md:[&>select]:h-9"
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          aria-label="Số ngày"
        >
          <NativeSelectOption value={7}>7 ngày</NativeSelectOption>
          <NativeSelectOption value={14}>14 ngày</NativeSelectOption>
          <NativeSelectOption value={21}>21 ngày</NativeSelectOption>
          <NativeSelectOption value={31}>31 ngày</NativeSelectOption>
        </NativeSelect>
      </div>

      {error ? (
        <ErrorBlock error={error} />
      ) : isLoading || !data ? (
        <LoadingBlock />
      ) : data.properties.length === 0 ? (
        <Card>
          <EmptyState title="Chưa có phòng nào" description="Vào mục Tòa & phòng để thêm tòa và phòng." />
        </Card>
      ) : (
        <Card className="min-h-0 flex-1 gap-0 py-0">
          {/* Cuộn cả hai chiều trong khung để hàng ngày và cột phòng luôn dính. */}
          <div
            ref={observeViewport}
            role="region"
            aria-label="Lịch phòng theo ngày"
            tabIndex={0}
            data-no-pull
            className="min-h-0 flex-1 overflow-auto overscroll-contain"
          >
            <div style={{ width: roomCol + dates.length * cell }}>
              {/* Hàng tiêu đề ngày */}
              <div className="sticky top-0 z-20 flex border-b bg-card">
                <div className="sticky left-0 z-30 flex shrink-0 items-center justify-center border-r bg-card text-xs font-medium text-muted-foreground" style={{ width: roomCol }}>
                  Phòng
                </div>
                {dates.map((d) => (
                  <div
                    key={d}
                    className={cn(
                      'shrink-0 border-r border-border/60 py-1.5 text-center text-xs leading-tight',
                      d === today ? 'bg-primary/10 font-semibold text-primary' : isWeekend(d) && 'bg-muted',
                    )}
                    style={{ width: cell }}
                  >
                    <div className={d === today ? undefined : 'text-muted-foreground'}>{weekday(d)}</div>
                    <div>{formatShortDate(d)}</div>
                  </div>
                ))}
              </div>

              {data.properties.map((property) => (
                <div key={property.id}>
                  <div className="flex border-b bg-muted">
                    <div
                      className="sticky left-0 z-10 bg-muted px-2 py-1.5 text-xs font-semibold tracking-wide whitespace-nowrap text-muted-foreground uppercase sm:px-3"
                    >
                      {property.name}
                      {property.readOnly && <span className="ml-1 font-normal normal-case">(chỉ xem)</span>}
                    </div>
                  </div>
                  {property.rooms.map((room) => (
                    <div key={room.id} className="relative flex h-14 border-b border-border/60">
                      <div
                        className="sticky left-0 z-10 flex shrink-0 items-center border-r bg-card px-2 sm:px-3"
                        style={{ width: roomCol }}
                      >
                        <span className="truncate text-sm font-medium">{room.name}</span>
                      </div>
                      {dates.map((d) => (
                        <button
                          key={d}
                          type="button"
                          title={`Tạo booking phòng ${room.name} ngày ${formatShortDate(d)}`}
                          disabled={property.readOnly}
                          onClick={() => setChoice({ roomId: room.id, roomName: property.name + ' · ' + room.name, checkIn: d })}
                          className={cn(
                            'shrink-0 border-r border-border/60 hover:bg-primary/10 disabled:hover:bg-transparent',
                            d === today ? 'bg-primary/5' : isWeekend(d) && 'bg-muted/40',
                          )}
                          style={{ width: cell }}
                        />
                      ))}
                      {(byRoom.get(room.id) ?? []).map((b) => (
                        <BookingBar
                          key={b.id}
                          booking={b}
                          today={today}
                          from={from}
                          days={dates.length}
                          cell={cell}
                          offset={roomCol}
                          onClick={() => setDialog({ bookingId: b.id })}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}

      {choice && (
        <AppDialog open title="Chọn hình thức thuê" onClose={() => setChoice(null)}
          description={[choice.roomName, formatDate(choice.checkIn)].filter(Boolean).join(' · ')}>
          <div className="grid grid-cols-2 gap-3">
            <Button size="lg" onClick={() => { setDialog({ defaults: choice }); setChoice(null); }}>Thuê ngày</Button>
            <Button size="lg" variant="outline" onClick={() => { setLease(choice); setChoice(null); }}>Thuê tháng</Button>
            <Button variant="ghost" className="col-span-2" onClick={() => {
              setDialog({ defaults: { ...choice, kind: 'block' } });
              setChoice(null);
            }}><LockKeyhole /> Khóa phòng</Button>
          </div>
        </AppDialog>
      )}
      {lease && <LeaseEditor defaults={lease} onClose={() => setLease(null)} />}
      <BookingDialog
        open={!!dialog}
        bookingId={dialog?.bookingId ?? null}
        defaults={dialog?.defaults}
        onClose={() => setDialog(null)}
      />
    </div>
  );
}

// Pha màu trên nền thẻ đặc để đường kẻ ngày không hiện xuyên qua booking.
const barStyles = {
  upcoming: 'bg-[color-mix(in_srgb,var(--primary)_6%,var(--card))] text-primary font-medium ring-1 ring-inset ring-primary/35',
  current: 'bg-[color-mix(in_srgb,var(--primary)_16%,var(--card))] text-teal-950 dark:text-foreground font-semibold ring-1 ring-inset ring-primary/20 shadow-[inset_3px_0_0_var(--primary)]',
  past: 'bg-muted text-foreground/60 font-medium ring-1 ring-inset ring-border',
  block: 'border border-border bg-[repeating-linear-gradient(45deg,var(--muted),var(--muted)_5px,var(--card)_5px,var(--card)_10px)] text-foreground/60 font-medium',
};

function BookingBar({
  booking,
  today,
  from,
  days,
  cell,
  offset,
  onClick,
}: {
  booking: CalendarBooking;
  today: string;
  from: string;
  days: number;
  cell: number;
  offset: number;
  onClick: () => void;
}) {
  // Thanh bắt đầu giữa ô ngày đến và kết thúc giữa ô ngày đi (giống lịch khách sạn).
  const start = Math.max(diffDays(from, booking.checkIn) + 0.5, 0);
  const end = Math.min(diffDays(from, booking.checkOut) + 0.5, days);
  if (end <= 0 || start >= days) return null;
  const phase = bookingPhase(booking, today);
  const channel = phase === 'block' ? null : booking.channel;
  const label = booking.kind === 'monthly' ? `Thuê tháng · ${booking.guestName}`
    : phase === 'block' ? 'Khóa phòng' : booking.guestName || channel?.name || 'Đặt phòng';
  const width = (end - start) * cell - 2;
  const compact = width < 96;
  const description = [
    label,
    channel?.name,
    `${booking.checkIn} → ${booking.checkOut}`,
    phase === 'past' && 'Đã qua ngày trả phòng',
    phase === 'current' && booking.checkOut === today && 'Trả phòng hôm nay',
    booking.pendingClosures > 0 && `Chưa khóa lịch trên ${booking.pendingClosures} kênh`,
    booking.hasConflict && 'Trùng lịch',
  ].filter(Boolean).join(' · ');

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={description}
      title={description}
      className={cn(
        'absolute top-1.5 bottom-1.5 z-[5] flex items-center overflow-clip rounded-md text-left text-[13px] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary',
        barStyles[phase],
        booking.hasConflict && 'shadow-none ring-2 ring-inset ring-red-500',
      )}
      style={{ left: offset + start * cell + 1, width }}
    >
      <span
        className={cn(
          'sticky flex min-w-0 items-center',
          compact ? 'w-full flex-col gap-0.5 px-0.5 text-xs leading-4' : 'gap-1.5 px-2 max-md:max-w-[calc(100vw-6rem)]',
        )}
        style={{ left: offset }}
      >
        <span className={cn(
          'relative grid shrink-0 place-items-center',
          channel && 'size-5 rounded-[5px] bg-white',
        )}>
          {channel && <ChannelIcon channel={channel} size={15} />}
          {phase === 'block' && <LockKeyhole size={14} aria-hidden />}
          {booking.pendingClosures > 0 && (
            <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-amber-500 ring-1 ring-white" />
          )}
        </span>
        {width >= 40 && <span className="min-w-0 max-w-full truncate">{label}</span>}
      </span>
    </button>
  );
}
