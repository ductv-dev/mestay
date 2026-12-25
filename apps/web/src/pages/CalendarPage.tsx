import { addDays, diffDays, isValidIsoDate, nowLocal, type CalendarBooking } from '@mestay/shared';
import {
  CalendarClock, CalendarDays, CalendarRange, ChevronLeft, ChevronRight, CircleAlert, Clock, ClockAlert, LockKeyhole, Plus, SearchCheck, Wallet,
} from 'lucide-react';
import { Link } from 'react-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { BookingDialog, type BookingDefaults } from '@/components/BookingDialog';
import { LeaseEditor } from '@/components/LeaseForms';
import { HourTimeline } from '@/components/HourTimeline';
import { AppDialog } from '@/components/common/app-dialog';
import { ChannelIcon } from '@/components/common/channel-icon';
import { EmptyState, ErrorBlock, LoadingBlock } from '@/components/common/page';
import { SyncStatus } from '@/components/common/sync-status';
import { Button } from '@/components/ui/button';
import { ButtonGroup } from '@/components/ui/button-group';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { AppSelect } from '@/components/common/app-select';
import { bookingPhase, calendarRange, dailyOccupancy, leaseNotice, type LeaseNotice } from '@/lib/calendar';
import { formatDate, formatPercent, formatShortDate, formatTimeRange, isWeekend, weekday } from '@/lib/format';
import { PropertySelect } from '@/components/common/property-select';
import { usePropertyFilter } from '@/lib/property-filter';
import { useCalendar, useProperties } from '@/lib/queries';
import { featuresOf, rentalsOf, roomRentals } from '@/lib/rental';
import { useTodayIso } from '@/lib/sync';
import { useIsMobile } from '@/lib/use-mobile';
import { cn } from '@/lib/utils';

export function CalendarPage() {
  const today = useTodayIso();
  const isMobile = useIsMobile();
  const [selectedFrom, setFrom] = useState('');
  const from = selectedFrom || today;
  const [days, setDays] = useState(isMobile ? 14 : 21);
  /** day: phòng × ngày; hour: một ngày theo giờ cho các tòa bật thuê giờ. */
  const [view, setView] = useState<'day' | 'hour'>('day');
  // Lịch chỉ có tòa đang hoạt động: tòa tạm dừng đang chọn ở trang khác thì xem tất cả.
  const [propertyId, setPropertyId] = usePropertyFilter({ activeOnly: true });
  const { dates, queryFrom, to } = useMemo(() => calendarRange(from, view === 'hour' ? 1 : days), [from, days, view]);
  const sync = useCalendar(queryFrom, to, propertyId || undefined);
  const { data, isLoading, error } = sync;
  const { data: properties = [] } = useProperties();
  const [dialog, setDialog] = useState<{ bookingId?: string; defaults?: BookingDefaults } | null>(null);
  const [lease, setLease] = useState<BookingDefaults | null>(null);
  const [choice, setChoice] = useState<{
    checkIn: string; propertyId?: string; roomId?: string; roomName?: string;
    /** Hình thức thuê được của phòng đã chọn, hoặc của các phòng đang xem khi chưa chọn phòng. */
    rentals: { daily: boolean; monthly: boolean; hourly: boolean };
  } | null>(null);
  const hourlyProperties = useMemo(() => data?.properties.filter((property) => property.hourly) ?? [], [data]);
  const hourView = view === 'hour' && hourlyProperties.length > 0;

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
  // Lượt thuê giờ gom theo phòng và ngày nhận, hiện thành một nhãn trong ô ngày.
  const hourlyByCell = useMemo(() => {
    const map = new Map<string, CalendarBooking[]>();
    for (const b of data?.bookings ?? []) {
      if (!b.hourly) continue;
      const key = `${b.roomId}|${b.checkIn}`;
      map.set(key, [...(map.get(key) ?? []), b]);
    }
    return map;
  }, [data]);

  const occupancy = useMemo(() => {
    const roomIds = data?.properties.flatMap((property) => property.rooms.map((room) => room.id)) ?? [];
    return dailyOccupancy(dates, roomIds, byRoom);
  }, [data, dates, byRoom]);

  const notices = useMemo(() => {
    const result = new Map<string, LeaseNotice>();
    for (const booking of data?.bookings ?? []) {
      const notice = leaseNotice(booking, today);
      if (notice && booking.checkOut >= from) result.set(booking.id, notice);
    }
    return result;
  }, [data, today, from]);

  const step = hourView ? 1 : isMobile ? 3 : 7;
  const now = nowLocal();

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
        <Button asChild variant="outline" size={isMobile ? 'icon-lg' : 'lg'} className="max-md:size-11">
          <Link to="/availability" aria-label="Tìm phòng trống"><SearchCheck className="max-md:size-5" /> {!isMobile && 'Tìm phòng trống'}</Link>
        </Button>
        <Button
          size={isMobile ? 'icon-lg' : 'lg'}
          className="max-md:size-11"
          onClick={() => setChoice({
            checkIn: from, propertyId,
            rentals: rentalsOf(roomRentals(data?.properties.filter((p) => !p.readOnly) ?? [])),
          })}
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
            <label className="relative flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 border bg-card text-sm font-medium focus-within:ring-2 focus-within:ring-ring min-[560px]:min-w-32 md:min-w-36">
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
        <PropertySelect
          className="flex-1 md:max-w-72"
          triggerClassName="h-11 bg-card"
          value={propertyId}
          onChange={setPropertyId}
          properties={properties.filter((property) => property.isActive)}
        />
        {!hourView && (
          <AppSelect
            className="shrink-0"
            triggerClassName="h-11 bg-card"
            value={String(days)}
            onValueChange={(value) => setDays(Number(value))}
            aria-label="Số ngày"
            options={[7, 14, 21, 31].map((n) => ({ value: String(n), label: `${n} ngày` }))}
          />
        )}
        {(hourlyProperties.length > 0 || view === 'hour') && (
          <ButtonGroup aria-label="Kiểu xem lịch" className="shrink-0 [&>button]:max-md:size-11">
            <Button variant={hourView ? 'outline' : 'default'} size={isMobile ? 'icon-lg' : 'lg'} onClick={() => setView('day')}
              aria-pressed={!hourView} aria-label="Ngày" title="Xem theo ngày">
              <CalendarDays /> {!isMobile && 'Ngày'}
            </Button>
            <Button variant={hourView ? 'default' : 'outline'} size={isMobile ? 'icon-lg' : 'lg'} onClick={() => setView('hour')}
              aria-pressed={hourView} disabled={!hourlyProperties.length} aria-label="Giờ" title="Xem theo giờ">
              <Clock /> {!isMobile && 'Giờ'}
            </Button>
          </ButtonGroup>
        )}
      </div>

      {!error && notices.size > 0 && (
        <div className="grid shrink-0 grid-cols-2 items-center gap-x-2 gap-y-1 text-[11px] min-[360px]:flex min-[380px]:gap-x-3 font-medium text-muted-foreground sm:gap-x-5 sm:text-xs"
          aria-label="Nhắc hạn thuê tháng" role="group">
          {Object.values(noticeStyles).map(({ icon: Icon, label, accent }) => (
            <span key={label} className="inline-flex items-center gap-1">
              <Icon className={cn('size-4 rounded-[4px] p-0.5 text-white', accent)} aria-hidden />{label}
            </span>
          ))}
        </div>
      )}

      {error ? (
        <ErrorBlock error={error} />
      ) : isLoading || !data ? (
        <LoadingBlock />
      ) : data.properties.length === 0 ? (
        <Card>
          <EmptyState title="Chưa có phòng nào" description="Vào mục Tòa & phòng để thêm tòa và phòng." />
        </Card>
      ) : hourView ? (
        <Card className="min-h-0 flex-1 gap-0 py-0">
          <HourTimeline
            date={from}
            now={now}
            properties={hourlyProperties}
            bookings={data.bookings}
            onOpen={(bookingId) => setDialog({ bookingId })}
            onCreate={(room, startTime) => setDialog({
              defaults: { propertyId: room.propertyId, roomId: room.roomId, checkIn: from, hourly: true, startTime },
            })}
          />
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
            className="min-h-0 flex-1 overflow-auto overscroll-contain scroll-py-12"
          >
            <div className="flex min-h-full flex-col" style={{ width: roomCol + dates.length * cell }}>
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
                          onClick={() => setChoice({
                            roomId: room.id, roomName: property.name + ' · ' + room.name, checkIn: d,
                            rentals: rentalsOf([{ mode: room.rentalMode, features: featuresOf(property) }]),
                          })}
                          className={cn(
                            'shrink-0 border-r border-border/60 hover:bg-primary/10 disabled:hover:bg-transparent',
                            d === today ? 'bg-primary/5' : isWeekend(d) && 'bg-muted/40',
                          )}
                          style={{ width: cell }}
                        />
                      ))}
                      {dates.map((d, index) => {
                        const cellStays = hourlyByCell.get(`${room.id}|${d}`);
                        return cellStays && (
                          <HourlyChip key={`h-${d}`} stays={cellStays} index={index} cell={cell} offset={roomCol} now={now}
                            nights={byRoom.get(room.id) ?? []} date={d}
                            onClick={() => {
                              if (cellStays.length === 1) setDialog({ bookingId: cellStays[0]!.id });
                              else { setView('hour'); changeStart(d); }
                            }} />
                        );
                      })}
                      {(byRoom.get(room.id) ?? []).filter((b) => !b.hourly).map((b) => (
                        <BookingBar
                          key={b.id}
                          booking={b}
                          notice={notices.get(b.id)}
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
              <div className="sticky bottom-0 z-20 mt-auto flex border-t bg-card text-center text-xs">
                <div className="sticky left-0 z-10 flex shrink-0 items-center justify-center border-r bg-muted font-semibold text-primary"
                  style={{ width: roomCol }}>
                  Kín phòng
                </div>
                {occupancy.map(({ date, occupied, total, rate }) => (
                  <div key={date} style={{ width: cell }}
                    title={`${formatDate(date)} · ${occupied}/${total} phòng có khách`}
                    className={cn('shrink-0 border-r border-border/60 py-1.5 tabular-nums',
                      date === today ? 'bg-primary/10' : 'bg-muted/50')}>
                    <div className="font-semibold text-primary">{formatPercent(rate)}</div>
                    <div className="text-[11px] text-muted-foreground">{occupied}/{total}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Card>
      )}

      {choice && (
        <AppDialog open title="Chọn hình thức thuê" onClose={() => setChoice(null)}
          description={[choice.roomName, formatDate(choice.checkIn)].filter(Boolean).join(' · ')}>
          <div className="grid grid-cols-2 gap-3">
            {choice.rentals.daily && (
              <Button size="lg" className={cn(!choice.rentals.monthly && !choice.rentals.hourly && 'col-span-2')}
                onClick={() => { setDialog({ defaults: stayOf(choice) }); setChoice(null); }}>Thuê ngày</Button>
            )}
            {choice.rentals.hourly && (
              <Button size="lg" variant="outline" className={cn(!choice.rentals.daily && 'col-span-2')}
                onClick={() => { setDialog({ defaults: { ...stayOf(choice), hourly: true } }); setChoice(null); }}>
                <Clock /> Thuê giờ
              </Button>
            )}
            {choice.rentals.monthly && (
              <Button size="lg" variant={choice.rentals.daily ? 'outline' : 'default'}
                className={cn((!choice.rentals.daily || choice.rentals.hourly) && 'col-span-2')}
                onClick={() => { setLease(stayOf(choice)); setChoice(null); }}>Thuê tháng</Button>
            )}
            <Button variant="ghost" className="col-span-2" onClick={() => {
              setDialog({ defaults: { ...stayOf(choice), kind: 'block' } });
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

/** Bỏ thông tin hình thức thuê, chỉ giữ phòng và ngày để điền sẵn biểu mẫu. */
const stayOf = ({ rentals: _, ...stay }: { rentals: unknown } & BookingDefaults) => stay;

// Pha màu trên nền thẻ đặc để đường kẻ ngày không hiện xuyên qua booking.
const barStyles = {
  upcoming: 'bg-blue-50 text-blue-950 font-medium ring-1 ring-inset ring-primary/35',
  current: 'bg-primary text-primary-foreground font-semibold ring-1 ring-inset ring-primary',
  past: 'bg-muted text-foreground/60 font-medium ring-1 ring-inset ring-border',
  block: 'border border-border bg-[repeating-linear-gradient(45deg,var(--muted),var(--muted)_5px,var(--card)_5px,var(--card)_10px)] text-foreground/60 font-medium',
};

const noticeStyles = {
  expiring: {
    label: 'Sắp hết hạn', icon: CalendarClock, accent: 'bg-violet-700',
    bar: 'bg-violet-100 text-violet-950 ring-violet-300',
  },
  due: {
    label: 'Đến kỳ', icon: Wallet, accent: 'bg-amber-700',
    bar: 'bg-amber-100 text-amber-950 ring-amber-400',
  },
  late: {
    label: 'Trễ 1–6 ngày', icon: ClockAlert, accent: 'bg-orange-700',
    bar: 'bg-orange-200 text-orange-950 ring-orange-400',
  },
  overdue: {
    label: 'Trễ ≥7 ngày', icon: CircleAlert, accent: 'bg-red-700',
    bar: 'bg-red-100 text-red-950 ring-red-400',
  },
} satisfies Record<LeaseNotice['tone'], { label: string; icon: typeof CalendarClock; accent: string; bar: string }>;

function BookingBar({
  booking,
  notice,
  today,
  from,
  days,
  cell,
  offset,
  onClick,
}: {
  booking: CalendarBooking;
  notice?: LeaseNotice;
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
  const monthly = booking.kind === 'monthly';
  const style = notice && noticeStyles[notice.tone];
  const LeaseIcon = style?.icon ?? CalendarRange;
  const channel = booking.kind === 'reservation' ? booking.channel : null;
  const label = monthly ? booking.guestName
    : phase === 'block' ? 'Khóa phòng' : booking.guestName || channel?.name || 'Đặt phòng';
  const width = (end - start) * cell - 2;
  const compact = width < 96;
  const showNote = notice && width >= 76;
  const description = [
    monthly && 'Thuê tháng',
    label,
    notice?.text,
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
        style ? ['font-semibold ring-1 ring-inset', style.bar] : barStyles[phase],
        booking.hasConflict && 'shadow-none ring-2 ring-inset ring-red-500',
      )}
      style={{ left: offset + start * cell + 1, width }}
    >
      <span
        className={cn(
          'sticky flex min-w-0 items-center',
          compact ? 'w-full flex-col gap-0.5 px-0.5 text-xs leading-4' : 'gap-1.5 px-2 max-md:max-w-[calc(100vw-6rem)]',
          showNote && compact && 'gap-0 leading-[14px]',
        )}
        style={{ left: offset }}
      >
        {!(showNote && compact) && <span className={cn(
          'relative grid shrink-0 place-items-center',
          (channel || monthly) && 'size-5 rounded-[5px]',
          channel && 'bg-white',
          monthly && (style ? ['text-white', style.accent] : 'bg-teal-50 text-teal-800 ring-1 ring-inset ring-teal-700/20'),
        )}>
          {monthly && <LeaseIcon size={15} strokeWidth={2.25} aria-hidden />}
          {channel && <ChannelIcon channel={channel} size={15} />}
          {phase === 'block' && <LockKeyhole size={14} aria-hidden />}
          {booking.pendingClosures > 0 && (
            <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-amber-500 ring-1 ring-white" />
          )}
        </span>}
        {width >= 40 && (
          <span className="min-w-0 max-w-full">
            <span className="block truncate">{label}</span>
            {showNote && (
              <span className="block truncate text-[11px] leading-4 font-medium">
                {width < 150 || (width < 210 && notice.text.length > 23) ? notice.short : notice.text}
              </span>
            )}
          </span>
        )}
      </span>
    </button>
  );
}

/**
 * Lượt thuê giờ của một phòng trong một ngày: một nhãn trong ô ngày, nằm vào nửa ô còn trống
 * (nửa trái là khách đêm trước trả phòng, nửa phải là khách đêm đó nhận phòng).
 */
function HourlyChip({ stays, nights, date, index, cell, offset, now, onClick }: {
  stays: CalendarBooking[];
  nights: CalendarBooking[];
  date: string;
  index: number;
  cell: number;
  offset: number;
  now: string;
  onClick: () => void;
}) {
  const daily = nights.filter((b) => !b.hourly);
  const leftBusy = daily.some((b) => b.checkOut === date);
  const rightBusy = daily.some((b) => b.checkIn === date);
  const sorted = [...stays].sort((a, b) => (a.startsAt ?? '').localeCompare(b.startsAt ?? ''));
  const first = sorted[0]!;
  const past = sorted.every((b) => (b.endsAt ?? '') <= now);
  const both = leftBusy && rightBusy;
  const left = offset + index * cell + (leftBusy && !both ? cell / 2 : 0) + (both ? cell / 2 - 14 : 3);
  const width = both ? 28 : (leftBusy || rightBusy ? cell / 2 : cell) - 6;
  const times = sorted.map((b) => (b.hourly ? formatTimeRange(b.hourly.start, b.hourly.end) : '')).filter(Boolean);
  const description = `${stays.length} lượt thuê giờ ${formatShortDate(date)}: ${times.join(', ')}`;
  return (
    <button type="button" onClick={onClick} title={description} aria-label={description}
      className={cn('absolute z-[6] flex items-center justify-center gap-0.5 overflow-clip rounded-md text-[11px] font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-primary',
        both ? 'top-0.5 h-5' : 'top-1.5 bottom-1.5',
        past ? 'bg-muted text-foreground/60 ring-1 ring-inset ring-border' : 'bg-violet-100 text-violet-900 ring-1 ring-inset ring-violet-300')}
      style={{ left, width }}>
      <Clock className="size-3 shrink-0" aria-hidden />
      {stays.length > 1 ? stays.length : width >= 44 && first.hourly ? first.hourly.start.slice(11, 16) : null}
    </button>
  );
}
