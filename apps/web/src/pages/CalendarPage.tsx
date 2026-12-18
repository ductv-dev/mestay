import { addDays, diffDays, eachDay, todayIso, type CalendarBooking } from '@mestay/shared';
import { ChevronLeft, ChevronRight, LockKeyhole, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { BookingDialog, type BookingDefaults } from '@/components/BookingDialog';
import { ChannelIcon } from '@/components/common/channel-icon';
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader } from '@/components/common/page';
import { SyncStatus } from '@/components/common/sync-status';
import { Button } from '@/components/ui/button';
import { ButtonGroup } from '@/components/ui/button-group';
import { Card } from '@/components/ui/card';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { formatShortDate, isWeekend, weekday } from '@/lib/format';
import { useCalendar, useChannels, useProperties } from '@/lib/queries';
import { useTodayIso } from '@/lib/sync';
import { useIsMobile } from '@/lib/use-mobile';
import { cn } from '@/lib/utils';

export function CalendarPage() {
  const today = useTodayIso();
  const isMobile = useIsMobile();
  // Điện thoại: ô nhỏ hơn, cột tên phòng hẹp hơn.
  const cell = isMobile ? 56 : 64;
  const roomCol = isMobile ? 68 : 152;
  const [selectedFrom, setFrom] = useState('');
  const from = selectedFrom || addDays(today, -1);
  const [days, setDays] = useState(() => (window.matchMedia('(max-width: 767px)').matches ? 14 : 21));
  const [propertyId, setPropertyId] = useState('');
  const to = addDays(from, days - 1);
  const sync = useCalendar(from, to, propertyId || undefined);
  const { data, isLoading, error } = sync;
  const { data: properties = [] } = useProperties();
  const [dialog, setDialog] = useState<{ bookingId?: string; defaults?: BookingDefaults } | null>(null);

  const dates = useMemo(() => eachDay(from, to), [from, to]);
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

  return (
    <>
      <PageHeader
        title="Lịch phòng"
        description={isMobile ? undefined : 'Tất cả booking từ mọi kênh trên một màn hình. Bấm ô trống để tạo booking.'}
        actions={
          isMobile ? undefined : (
            <Button size="lg" onClick={() => setDialog({ defaults: { checkIn: todayIso() } })}>
              <Plus /> Tạo booking
            </Button>
          )
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <ButtonGroup>
          <Button variant="outline" size="icon-lg" onClick={() => setFrom(addDays(from, -step))} aria-label="Lùi">
            <ChevronLeft />
          </Button>
          <Button variant="outline" size="lg" onClick={() => setFrom('')}>
            Hôm nay
          </Button>
          <Button variant="outline" size="icon-lg" onClick={() => setFrom(addDays(from, step))} aria-label="Tới">
            <ChevronRight />
          </Button>
        </ButtonGroup>
        <NativeSelect value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Số ngày">
          <NativeSelectOption value={7}>7 ngày</NativeSelectOption>
          <NativeSelectOption value={14}>14 ngày</NativeSelectOption>
          <NativeSelectOption value={21}>21 ngày</NativeSelectOption>
          <NativeSelectOption value={31}>31 ngày</NativeSelectOption>
        </NativeSelect>
        <NativeSelect
          className="w-full sm:w-auto"
          value={propertyId}
          onChange={(e) => setPropertyId(e.target.value)}
          aria-label="Tòa"
        >
          <NativeSelectOption value="">Tất cả tòa</NativeSelectOption>
          {properties.map((p) => (
            <NativeSelectOption key={p.id} value={p.id}>
              {p.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <SyncStatus query={sync} />
      <Legend />

      {error ? (
        <ErrorBlock error={error} />
      ) : isLoading || !data ? (
        <LoadingBlock />
      ) : data.properties.length === 0 ? (
        <Card>
          <EmptyState title="Chưa có phòng nào" description="Vào mục Tòa & phòng để thêm tòa và phòng." />
        </Card>
      ) : (
        <Card className="gap-0 py-0">
          {/* Cuộn cả hai chiều trong khung để hàng ngày và cột phòng luôn dính. */}
          <div className="max-h-[calc(100dvh-13rem)] overflow-auto overscroll-contain lg:max-h-[calc(100dvh-12rem)]">
            <div style={{ width: roomCol + dates.length * cell }}>
              {/* Hàng tiêu đề ngày */}
              <div className="sticky top-0 z-20 flex border-b bg-card">
                <div className="sticky left-0 z-30 shrink-0 border-r bg-card" style={{ width: roomCol }} />
                {dates.map((d) => (
                  <div
                    key={d}
                    className={cn(
                      'shrink-0 border-r border-border/60 py-1.5 text-center text-xs leading-tight',
                      isWeekend(d) && 'bg-muted',
                      d === today && 'bg-primary/10 font-semibold text-primary',
                    )}
                    style={{ width: cell }}
                  >
                    <div className="text-muted-foreground">{weekday(d)}</div>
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
                          onClick={() => setDialog({ defaults: { roomId: room.id, checkIn: d } })}
                          className={cn(
                            'shrink-0 border-r border-border/60 hover:bg-primary/10 disabled:hover:bg-transparent',
                            isWeekend(d) && 'bg-muted/60',
                            d === today && 'bg-primary/5',
                          )}
                          style={{ width: cell }}
                        />
                      ))}
                      {(byRoom.get(room.id) ?? []).map((b) => (
                        <BookingBar
                          key={b.id}
                          booking={b}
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

      {/* Điện thoại: nút tạo booking nổi phía trên thanh điều hướng */}
      <Button
        size="icon-lg"
        className="fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 size-14 rounded-full shadow-lg md:hidden [&_svg:not([class*='size-'])]:size-6"
        onClick={() => setDialog({ defaults: { checkIn: todayIso() } })}
        aria-label="Tạo booking"
      >
        <Plus />
      </Button>

      <BookingDialog
        open={!!dialog}
        bookingId={dialog?.bookingId ?? null}
        defaults={dialog?.defaults}
        onClose={() => setDialog(null)}
      />
    </>
  );
}

function BookingBar({
  booking,
  from,
  days,
  cell,
  offset,
  onClick,
}: {
  booking: CalendarBooking;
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
  const isBlock = booking.kind === 'block';
  const channelName = booking.channel?.name ?? 'Khóa phòng';
  const label = isBlock ? 'Khóa phòng' : (booking.guestName ?? channelName);
  const color = booking.channel?.color ?? '#64748b';
  const compact = end - start <= 1;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label}, ${channelName}, ${booking.checkIn} → ${booking.checkOut}`}
      title={[
        label,
        channelName,
        `${booking.checkIn} → ${booking.checkOut}`,
        booking.pendingClosures ? `Chưa khóa lịch trên ${booking.pendingClosures} kênh` : null,
      ]
        .filter(Boolean)
        .join(' · ')}
      className={cn(
        'absolute top-1.5 bottom-1.5 z-[5] flex items-center overflow-clip rounded-xl border text-left text-xs font-semibold shadow-sm',
        isBlock
          ? 'border-slate-400 bg-[repeating-linear-gradient(45deg,#e2e8f0,#e2e8f0_6px,#f1f5f9_6px,#f1f5f9_12px)] text-slate-600'
          : 'border-black/10 text-white',
        booking.hasConflict && 'ring-2 ring-red-500 ring-offset-1',
      )}
      style={{
        left: offset + start * cell + 1,
        width: (end - start) * cell - 2,
        ...(isBlock ? {} : { backgroundColor: color }),
      }}
    >
      <span
        className={cn(
          'sticky flex min-w-0 items-center',
          compact ? 'w-full flex-col px-0.5 text-[11px]' : 'gap-1.5 px-1.5',
        )}
        style={{ left: offset }}
      >
        <span className="relative shrink-0">
          {booking.channel
            ? <ChannelIcon channel={booking.channel} size={15} mono />
            : <LockKeyhole size={14} aria-hidden />}
          {booking.pendingClosures > 0 && (
            <span className="absolute -top-1 -right-1 size-2 rounded-full bg-amber-400 ring-1 ring-white" aria-label="Chưa khóa lịch kênh khác" />
          )}
        </span>
        <span className="max-w-full truncate">{label}</span>
      </span>
    </button>
  );
}

function Legend() {
  const { data: channels = [] } = useChannels();
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      {channels
        .filter((c) => c.enabled)
        .map((c) => (
          <span key={c.id} className="flex items-center gap-1.5">
            <ChannelIcon channel={c} size={16} />
            {c.name}
          </span>
        ))}
      <span className="flex items-center gap-1.5">
        <LockKeyhole size={14} /> Khóa phòng
      </span>
      <span className="flex items-center gap-1.5">
        <span className="size-2 rounded-full bg-amber-400" /> Chưa khóa kênh khác
      </span>
      <span className="flex items-center gap-1.5">
        <span className="size-3 rounded-sm ring-2 ring-red-500" /> Trùng lịch
      </span>
    </div>
  );
}
