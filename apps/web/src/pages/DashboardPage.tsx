import {
  addDays, diffDays, eachDay, paymentTone, PAYMENT_NOTICE_DAYS, STAY_NOTICE_DAYS,
  type Booking, type CalendarBooking, type StayReminder, type TodaySummary,
} from '@mestay/shared';
import { AlertTriangle, ArrowRight, Bell, Check, ChevronRight, CircleCheck, SearchCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { BookingDialog } from '@/components/BookingDialog';
import { BookingList } from '@/components/BookingList';
import { ActionButton } from '@/components/common/action-button';
import { ChannelBadge } from '@/components/common/channel-badge';
import { ErrorBlock, PageHeader, Pill, Spinner } from '@/components/common/page';
import { PropertySelect } from '@/components/common/property-select';
import { SyncStatus } from '@/components/common/sync-status';
import { ChannelShare, PropertyShare } from '@/components/dashboard/breakdowns';
import { OccupancyOutlook, OutlookSkeleton, type OutlookDay } from '@/components/dashboard/occupancy-outlook';
import { PeriodPicker, type Period } from '@/components/dashboard/period-picker';
import { RevenueChart, RevenueLegend } from '@/components/dashboard/revenue-chart';
import { SummaryCard, SummarySkeleton, type Delta } from '@/components/dashboard/summary-card';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useUser } from '@/lib/auth';
import { dailyOccupancy } from '@/lib/calendar';
import { change, dailyRevenue, previousRange, quickRange, rangeLabel } from '@/lib/dashboard';
import { formatDate, formatDateTime, formatNumber, formatPercent, formatVND, weekday } from '@/lib/format';
import { usePropertyFilter } from '@/lib/property-filter';
import { useCalendar, useConflicts, useProperties, useResolveConflict, useRevenue, useToday } from '@/lib/queries';
import { useTodayIso } from '@/lib/sync';
import { cn } from '@/lib/utils';

/** Số ngày của lịch kín phòng, tính từ hôm nay (4 tuần). */
const OUTLOOK_DAYS = 28;

function scrollToSection(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/**
 * Tổng quan. Từ màn rộng (xl) cột "Hôm nay" nằm bên phải; nhỏ hơn thì xếp theo thứ tự:
 * hôm nay, việc cần xử lý, khách đến/đi, kết quả kinh doanh (dùng `contents` + `order`).
 */
export function DashboardPage() {
  const user = useUser();
  const today = useTodayIso();
  const { data: properties = [] } = useProperties();
  const [propertyId, setPropertyId] = usePropertyFilter();
  const selected = properties.find((p) => p.id === propertyId);
  const sync = useToday(today, propertyId || undefined);
  const { data, error } = sync;
  const conflictQuery = useConflicts(!!data?.openConflicts);
  // Tên tòa không trùng trong một khách hàng nên lọc cảnh báo theo tên được.
  const conflicts = data?.openConflicts
    ? (conflictQuery.data ?? []).filter((c) => !selected || c.propertyName === selected.name)
    : [];
  const resolve = useResolveConflict();
  const [openId, setOpenId] = useState<string | null>(null);

  const outlookTo = addDays(today, OUTLOOK_DAYS - 1);
  const calendar = useCalendar(today, outlookTo, propertyId || undefined);
  const outlook = useMemo<OutlookDay[]>(() => {
    if (!calendar.data) return [];
    const byRoom = new Map<string, CalendarBooking[]>();
    for (const b of calendar.data.bookings) byRoom.set(b.roomId, [...(byRoom.get(b.roomId) ?? []), b]);
    const roomIds = calendar.data.properties.flatMap((property) => property.rooms.map((room) => room.id));
    return dailyOccupancy(eachDay(today, outlookTo), roomIds, byRoom);
  }, [calendar.data, today, outlookTo]);
  const tonight = outlook[0]?.date === today ? outlook[0] : undefined;

  const alertCount = data
    ? conflicts.length + data.pendingClosures.length + (data.leasesDue > 0 ? 1 : 0) + data.reminders.length
    : 0;

  return (
    <>
      <PageHeader
        title={`Xin chào, ${user.fullName}`}
        description={`${weekday(today) === 'CN' ? 'Chủ nhật' : `Thứ ${Number(weekday(today).slice(1))}`}, ${formatDate(today)}`}
        actions={<>
          <Button asChild size="lg" className="max-sm:h-11 max-sm:w-full">
            <Link to="/availability"><SearchCheck /> Tìm phòng trống</Link>
          </Button>
          {properties.length > 1 && (
            <PropertySelect className="w-full sm:w-60" triggerClassName="h-11 bg-card" value={propertyId} onChange={setPropertyId} properties={properties} />
          )}
        </>}
      />
      <SyncStatus query={sync} />
      <div className="grid gap-4 sm:gap-6 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
        <div className="contents xl:col-start-2 xl:row-start-1 xl:flex xl:flex-col xl:gap-6">
          <div className="order-1">
            {error ? <ErrorBlock error={error} />
              : <TodayPanel today={today} data={data} tonight={tonight} alertCount={alertCount} />}
          </div>
          {data && (
            <div className="order-3 grid gap-4 sm:gap-6 md:grid-cols-2 xl:grid-cols-1">
              <TodayList id="dashboard-arrivals" title="Khách đến hôm nay" bookings={data.arrivals} onOpen={setOpenId} />
              <TodayList id="dashboard-departures" title="Khách đi hôm nay" bookings={data.departures} onOpen={setOpenId} />
            </div>
          )}
        </div>

        <div className="contents xl:col-start-1 xl:row-start-1 xl:flex xl:min-w-0 xl:flex-col xl:gap-6">
          {data && (alertCount > 0 || resolve.error || conflictQuery.isLoading) && (
            <section id="dashboard-alerts" aria-label="Việc cần xử lý" className="order-2 grid scroll-mt-4 gap-4 sm:gap-6">
              {resolve.error && <ErrorBlock error={resolve.error} />}
              {conflictQuery.isLoading && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner /> Đang tải cảnh báo trùng phòng…</div>
              )}
              {conflicts.length > 0 && (
                <Card className="gap-0 py-0 ring-destructive/40">
                  <CardHeader className="border-b py-3">
                    <CardTitle className="flex items-center gap-2 text-destructive">
                      <AlertTriangle className="size-4 shrink-0" /> {conflicts.length} cảnh báo trùng phòng
                    </CardTitle>
                    <CardDescription>
                      Booking từ OTA rơi vào phòng đã có khách. Đổi phòng cho khách hoặc liên hệ kênh bán, rồi bấm Đã xử lý.
                    </CardDescription>
                  </CardHeader>
                  <ul className="divide-y">
                    {conflicts.map((c) => (
                      <li key={c.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0 text-sm">
                          <div className="font-medium">
                            {c.propertyName} · Phòng {c.roomName}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-muted-foreground">
                            <ChannelBadge channel={c.channel} />
                            <span>
                              {formatDate(c.checkIn)} → {formatDate(c.checkOut)}
                            </span>
                            <span>· phát hiện {formatDateTime(c.detectedAt)}</span>
                          </div>
                          {c.summary && <div className="text-xs text-muted-foreground">{c.summary}</div>}
                        </div>
                        <div className="flex shrink-0 gap-2">
                          {c.conflictingBookingId && (
                            <Button variant="ghost" disabled={resolve.isPending} onClick={() => setOpenId(c.conflictingBookingId)}>
                              Xem booking trùng
                            </Button>
                          )}
                          <ActionButton loading={resolve.isPending && resolve.variables === c.id} variant="outline" onClick={() => resolve.mutate(c.id)} disabled={resolve.isPending}>
                            <Check /> Đã xử lý
                          </ActionButton>
                        </div>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
              {data.pendingClosures.length > 0 && (
                <Card className="gap-0 py-0 ring-amber-300">
                  <CardHeader className="border-b py-3">
                    <CardTitle className="flex items-center gap-2 text-amber-800">
                      <AlertTriangle className="size-4 shrink-0" /> {data.pendingClosures.length} booking chưa khóa lịch trên kênh khác
                    </CardTitle>
                    <CardDescription>
                      Khóa ngày trên các kênh còn lại để tránh khách khác đặt trùng, rồi đánh dấu trong booking.
                    </CardDescription>
                  </CardHeader>
                  <BookingList bookings={data.pendingClosures} onOpen={setOpenId} />
                </Card>
              )}
              {data.leasesDue > 0 && (
                <Link to="/leases?due=1" className="flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm font-medium text-amber-900">
                  {data.leasesDue} hợp đồng thuê tháng cần xử lý hóa đơn hoặc thu tiền
                  <span className="shrink-0 underline">Xem ngay</span>
                </Link>
              )}
              {data.reminders.length > 0 && <StayReminders items={data.reminders} today={data.date} onOpen={setOpenId} />}
            </section>
          )}
          <BusinessResults className="order-4" today={today} propertyId={propertyId}
            showProperties={!propertyId && properties.length > 1} todayByProperty={data?.byProperty ?? []}
            outlook={outlook} outlookLoading={calendar.isLoading} outlookError={calendar.error} onSelectProperty={setPropertyId} />
        </div>
      </div>
      <BookingDialog open={!!openId} bookingId={openId} onClose={() => setOpenId(null)} />
    </>
  );
}

/** Số liệu hôm nay: khách đến, khách đi, phòng có khách, phòng còn trống đêm nay. */
function TodayPanel({ today, data, tonight, alertCount }: {
  today: string;
  data?: TodaySummary;
  tonight?: OutlookDay;
  alertCount: number;
}) {
  const tiles: { label: string; value: string; hint?: string; target?: string; to?: string }[] = data ? [
    { label: 'Khách đến', value: String(data.arrivals.length), hint: data.arrivals.length ? 'Xem danh sách' : undefined, target: data.arrivals.length ? 'dashboard-arrivals' : undefined },
    { label: 'Khách đi', value: String(data.departures.length), hint: data.departures.length ? 'Xem danh sách' : undefined, target: data.departures.length ? 'dashboard-departures' : undefined },
    {
      label: 'Phòng có khách', value: `${data.inHouseCount}/${data.activeRoomCount}`,
      hint: data.activeRoomCount ? `Công suất ${formatPercent(data.inHouseCount / data.activeRoomCount)}` : undefined,
    },
    { label: 'Trống đêm nay', value: tonight ? String(tonight.free) : '—', hint: 'Tìm phòng', to: `/availability?checkIn=${today}` },
  ] : [];
  const tile = 'flex min-h-20 flex-col rounded-lg bg-muted/60 p-3 text-left';
  return (
    <Card className="gap-3 p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">Hôm nay</h2>
        <span className="text-sm text-muted-foreground">{formatDate(today)}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {!data ? Array.from({ length: 4 }, (_, i) => <div key={i} className="h-20 animate-pulse rounded-lg bg-muted" />)
          : tiles.map((item) => {
            const body = <>
              <span className="text-xs text-muted-foreground">{item.label}</span>
              <span className="mt-0.5 text-2xl font-semibold tabular-nums">{item.value}</span>
              {item.hint && (
                <span className={cn('mt-auto flex items-center gap-1 text-xs', item.target || item.to ? 'font-medium text-primary' : 'text-muted-foreground')}>
                  {item.hint}{(item.target || item.to) && <ArrowRight className="size-3" />}
                </span>
              )}
            </>;
            if (item.to) return <Link key={item.label} to={item.to} className={cn(tile, 'hover:bg-muted')}>{body}</Link>;
            if (item.target) {
              const target = item.target;
              return <button key={item.label} type="button" className={cn(tile, 'hover:bg-muted')} onClick={() => scrollToSection(target)}>{body}</button>;
            }
            return <div key={item.label} className={tile}>{body}</div>;
          })}
      </div>
      {data && (alertCount > 0 ? (
        <button type="button" onClick={() => scrollToSection('dashboard-alerts')}
          className="flex min-h-10 items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 text-left text-sm font-medium text-amber-900 hover:bg-amber-100">
          <AlertTriangle className="size-4 shrink-0" />
          <span className="flex-1">{alertCount} việc cần xử lý</span>
          <ChevronRight className="size-4" />
        </button>
      ) : (
        <p className="flex min-h-10 items-center gap-2 rounded-lg bg-emerald-50 px-3 text-sm text-emerald-800">
          <CircleCheck className="size-4 shrink-0" /> Không có cảnh báo hay nhắc hạn
        </p>
      ))}
    </Card>
  );
}

/** Kết quả kinh doanh theo kỳ: chỉ số so với kỳ trước, biểu đồ theo ngày, theo kênh, theo tòa, lịch kín phòng. */
function BusinessResults({ className, today, propertyId, showProperties, todayByProperty, outlook, outlookLoading, outlookError, onSelectProperty }: {
  className?: string;
  today: string;
  propertyId: string;
  showProperties: boolean;
  todayByProperty: TodaySummary['byProperty'];
  outlook: OutlookDay[];
  outlookLoading: boolean;
  outlookError: unknown;
  onSelectProperty: (id: string) => void;
}) {
  const [period, setPeriod] = useState<Period>({ quick: 'month' });
  const range = 'quick' in period ? quickRange(period.quick, today) : period.custom;
  const before = previousRange(range);
  const current = useRevenue(range.from, range.to, propertyId || undefined, true);
  const previous = useRevenue(before.from, before.to, propertyId || undefined, true);
  const report = current.data;
  const last = previous.data;
  const refreshing = current.isPlaceholderData || previous.isPlaceholderData;
  const label = rangeLabel(range);
  const previousLabel = rangeLabel(before);
  const ready = report && last;

  const delta = (now: number, then: number): Delta => ({ kind: 'percent', value: change(now, then) });
  const cards = ready ? [
    {
      label: 'Doanh thu', value: formatVND(report.totalRevenue), previous: formatVND(last.totalRevenue),
      delta: delta(report.totalRevenue, last.totalRevenue),
      help: 'Tiền phòng chia theo từng đêm khách ở trong kỳ, gồm cả đêm đã đặt trước mà khách chưa đến. Thuê tháng tính theo kỳ thuê.',
    },
    {
      label: 'Công suất', value: formatPercent(report.occupancy), previous: formatPercent(last.occupancy),
      delta: { kind: 'points', value: last.roomNightsAvailable ? report.occupancy - last.occupancy : null } as Delta,
      help: 'Đêm phòng đã bán chia cho đêm phòng có thể bán (số phòng đang hoạt động × số ngày của kỳ).',
    },
    {
      label: 'Giá TB / đêm', value: formatVND(report.adr), previous: formatVND(last.adr),
      delta: delta(report.adr, last.adr),
      help: 'Doanh thu chia cho số đêm phòng đã bán (ADR).',
    },
    {
      label: 'Đêm đã bán', value: formatNumber(report.roomNightsSold), sub: `/ ${formatNumber(report.roomNightsAvailable)}`,
      previous: formatNumber(last.roomNightsSold), delta: delta(report.roomNightsSold, last.roomNightsSold),
      help: 'Mỗi phòng có khách trong một đêm là một đêm phòng. Số sau dấu "/" là đêm phòng có thể bán trong kỳ.',
    },
  ] : [];

  return (
    <section aria-labelledby="dashboard-business" className={cn('@container grid min-w-0 gap-4 sm:gap-5', className)}>
      <div className="flex flex-wrap items-end justify-between gap-3 border-t pt-4 sm:pt-6 xl:border-t-0 xl:pt-0">
        <div className="min-w-0">
          <h2 id="dashboard-business" className="flex items-center gap-2 text-lg font-semibold">
            Kết quả kinh doanh · {label}
            {refreshing && <Spinner />}
          </h2>
          <p className="text-sm text-muted-foreground">So với {previousLabel}</p>
        </div>
      </div>
      <PeriodPicker value={period} range={range} onChange={setPeriod} />

      {current.error || previous.error ? <ErrorBlock error={current.error ?? previous.error} /> : (
        <div className={cn('grid gap-4 transition-opacity sm:gap-5', refreshing && 'opacity-50')} aria-busy={refreshing}>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 @4xl:grid-cols-4">
            {ready ? cards.map((card) => <SummaryCard key={card.label} previousLabel="Kỳ trước" {...card} />)
              : Array.from({ length: 4 }, (_, i) => <SummarySkeleton key={i} />)}
          </div>

          {ready ? (
            <Card className="gap-4 p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Doanh thu theo ngày</p>
                  <p className="mt-0.5 text-2xl font-semibold tracking-tight tabular-nums">{formatVND(report.totalRevenue)}</p>
                </div>
                <div className="flex flex-col items-start gap-2 sm:items-end">
                  <Link to="/reports" className="inline-flex min-h-10 items-center gap-1 text-sm font-medium text-primary hover:underline lg:min-h-0">
                    Xem báo cáo <ArrowRight className="size-3.5" />
                  </Link>
                  <RevenueLegend currentLabel={label} previousLabel={previousLabel} />
                </div>
              </div>
              <RevenueChart current={dailyRevenue(report, range)} previous={dailyRevenue(last, before)} today={today}
                currentLabel={label} previousLabel={previousLabel} />
            </Card>
          ) : <div className="h-80 animate-pulse rounded-xl bg-card ring-1 ring-foreground/10" />}

          {ready ? (
            <div className={cn('grid gap-4 sm:gap-5', showProperties && '@3xl:grid-cols-2')}>
              <Card className="gap-0 py-0">
                <CardHeader className="border-b py-3">
                  <CardTitle>Theo kênh bán</CardTitle>
                  <CardDescription>Doanh thu, số đêm và tỉ trọng của từng kênh trong kỳ.</CardDescription>
                </CardHeader>
                <ChannelShare rows={report.byChannel} total={report.totalRevenue} />
              </Card>
              {showProperties && (
                <Card className="gap-0 py-0">
                  <CardHeader className="border-b py-3">
                    <CardTitle>Theo tòa ({report.byProperty.length})</CardTitle>
                    <CardDescription>Bấm vào một tòa để xem riêng tòa đó trên mọi trang.</CardDescription>
                  </CardHeader>
                  <PropertyShare rows={report.byProperty} today={todayByProperty} total={report.totalRevenue} onSelect={onSelectProperty} />
                </Card>
              )}
            </div>
          ) : <div className="h-64 animate-pulse rounded-xl bg-card ring-1 ring-foreground/10" />}
        </div>
      )}

      <Card className="gap-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold">Kín phòng 4 tuần tới</h3>
            <p className="text-sm text-muted-foreground">Số trong ô là phòng còn trống. Bấm một ngày để tìm phòng đêm đó.</p>
          </div>
          <Link to="/calendar" className="inline-flex min-h-10 items-center gap-1 text-sm font-medium text-primary hover:underline lg:min-h-0">
            Lịch phòng <ArrowRight className="size-3.5" />
          </Link>
        </div>
        {outlookError ? <ErrorBlock error={outlookError} />
          : outlookLoading ? <OutlookSkeleton />
          : <OccupancyOutlook days={outlook} today={today} propertyId={propertyId} />}
      </Card>
    </section>
  );
}

const reminderLabels: Record<StayReminder['kind'], string> = {
  lease: 'Hết hạn hợp đồng', payment: 'Thu tiền phòng', visa: 'Gia hạn visa',
  registration: 'Đăng ký lại lưu trú', temporaryResidence: 'Đăng ký lại tạm trú',
};

function StayReminders({ items, today, onOpen }: { items: StayReminder[]; today: string; onOpen: (id: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState('');
  const activeFilter = items.some((item) => item.kind === filter) ? filter : '';
  const filtered = items.filter((item) => !activeFilter || item.kind === activeFilter);
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="border-b py-4">
        <CardTitle className="flex items-center gap-2"><Bell className="size-4 text-amber-600" /> Nhắc hạn ({items.length})</CardTitle>
        <CardDescription>Hợp đồng và giấy tờ trước {STAY_NOTICE_DAYS} ngày · Tiền phòng trước {PAYMENT_NOTICE_DAYS} ngày</CardDescription>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {['', ...new Set(items.map((item) => item.kind))].map((kind) => (
            <Button key={kind} variant={activeFilter === kind ? 'default' : 'outline'} size="sm"
              aria-pressed={activeFilter === kind} onClick={() => { setFilter(kind); setExpanded(false); }}>
              {kind ? reminderLabels[kind as StayReminder['kind']] : 'Tất cả'}
            </Button>
          ))}
        </div>
      </CardHeader>
      <ul className="divide-y">
        {(expanded ? filtered : filtered.slice(0, 5)).map((item, index) => {
          const days = diffDays(today, item.date);
          const settled = item.amountDue != null && item.amountDue <= 0;
          return (
            <li key={index}>
              <button className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm hover:bg-muted/50"
                onClick={() => onOpen(item.bookingId)}>
                <span className="min-w-0 flex-1 wrap-anywhere">
                  <span className="block font-semibold">{reminderLabels[item.kind]} · {item.roomName}</span>
                  <span className="text-muted-foreground">{item.propertyName} · {item.name}</span>
                  {item.amountDue != null && item.amountDue > 0 && <span className="block font-semibold">Còn thu {formatVND(item.amountDue)}</span>}
                </span>
                <span className="shrink-0 text-right">
                  <Pill tone={settled ? 'blue' : item.kind === 'payment' ? paymentTone(item.date, today) : days < 0 ? 'red' : 'amber'}>
                    {settled ? item.amountDue! < 0 ? 'Còn dư' : 'Chờ tất toán' : days < 0 ? `Quá hạn ${-days} ngày` : days === 0 ? 'Đến hạn hôm nay' : `Còn ${days} ngày`}
                  </Pill>
                  <span className="block text-xs text-muted-foreground">{formatDate(item.date)}</span>
                </span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </button>
            </li>
          );
        })}
      </ul>
      {filtered.length > 5 && <Button variant="ghost" onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Thu gọn' : `Xem thêm ${filtered.length - 5} nhắc hạn`}
      </Button>}
    </Card>
  );
}

function TodayList({ id, title, bookings, onOpen }: { id: string; title: string; bookings: Booking[]; onOpen: (id: string) => void }) {
  return (
    <Card id={id} className="scroll-mt-4 gap-0 py-0">
      <CardHeader className={cn('py-3', bookings.length > 0 && 'border-b')}>
        <CardTitle className="flex items-baseline justify-between gap-2">
          <span>{title}{bookings.length > 0 && <span className="text-muted-foreground"> ({bookings.length})</span>}</span>
          {/* Danh sách trống thì chỉ một dòng, không chiếm chỗ. */}
          {bookings.length === 0 && <span className="text-sm font-normal text-muted-foreground">Không có</span>}
        </CardTitle>
      </CardHeader>
      {bookings.length > 0 && <BookingList bookings={bookings} onOpen={onOpen} />}
    </Card>
  );
}
