import {
  diffDays, paymentTone, endOfMonth, PAYMENT_NOTICE_DAYS, startOfMonth, STAY_NOTICE_DAYS,
  type Booking, type PropertyRevenue, type PropertyToday, type StayReminder,
} from '@mestay/shared';
import { AlertTriangle, Bell, Check, ChevronRight, SearchCheck } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { BookingDialog } from '@/components/BookingDialog';
import { BookingList } from '@/components/BookingList';
import { ChannelBadge } from '@/components/common/channel-badge';
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, Pill, StatCard } from '@/components/common/page';
import { SyncStatus } from '@/components/common/sync-status';
import { ActionButton } from '@/components/common/action-button';
import { PropertySelect } from '@/components/common/property-select';
import { useTableSort } from '@/components/common/table-sort';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@/components/ui/table';
import { useUser } from '@/lib/auth';
import { formatDate, formatDateTime, formatPercent, formatVND } from '@/lib/format';
import { usePropertyFilter } from '@/lib/property-filter';
import { useConflicts, useProperties, useResolveConflict, useRevenue, useToday } from '@/lib/queries';
import { useTodayIso } from '@/lib/sync';

export function DashboardPage() {
  const user = useUser();
  const today = useTodayIso();
  const { data: properties = [] } = useProperties();
  const [propertyId, setPropertyId] = usePropertyFilter();
  const selected = properties.find((p) => p.id === propertyId);
  const sync = useToday(today, propertyId || undefined);
  const { data, isLoading, error } = sync;
  const conflictQuery = useConflicts(!!data?.openConflicts);
  // Tên tòa không trùng trong một khách hàng nên lọc cảnh báo theo tên được.
  const conflicts = data?.openConflicts
    ? (conflictQuery.data ?? []).filter((c) => !selected || c.propertyName === selected.name)
    : [];
  const { data: month } = useRevenue(startOfMonth(today), endOfMonth(today), propertyId || undefined);
  const resolve = useResolveConflict();
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <>
      <PageHeader
        title={`Xin chào, ${user.fullName}`}
        description={`Hôm nay ${formatDate(today)}`}
        actions={<>
          <Button asChild size="lg" className="max-sm:h-11 max-sm:w-full">
            <Link to="/availability"><SearchCheck /> Tìm phòng trống</Link>
          </Button>
          {properties.length > 1 && (
            <PropertySelect className="w-full sm:w-60 [&>select]:h-11 [&>select]:bg-card" value={propertyId} onChange={setPropertyId} properties={properties} />
          )}
        </>}
      />
      <SyncStatus query={sync} />
      {error ? (
        <ErrorBlock error={error} />
      ) : isLoading || !data ? (
        <LoadingBlock />
      ) : (
        <div className="space-y-4 sm:space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <StatCard label="Khách đến hôm nay" value={data.arrivals.length} />
            <StatCard label="Khách đi hôm nay" value={data.departures.length} />
            <StatCard
              label="Phòng có khách"
              value={`${data.inHouseCount} / ${data.activeRoomCount}`}
              hint={data.activeRoomCount ? `Công suất ${formatPercent(data.inHouseCount / data.activeRoomCount)}` : undefined}
            />
            <StatCard
              label="Doanh thu tháng này"
              value={month ? formatVND(month.totalRevenue) : '—'}
              hint={month ? `Công suất ${formatPercent(month.occupancy)}` : undefined}
            />
          </div>

          {!propertyId && data.byProperty.length > 1 && (
            <PropertyOverview rows={data.byProperty} month={month?.byProperty} onSelect={setPropertyId} />
          )}

          {data.reminders.length > 0 && <StayReminders items={data.reminders} today={data.date} onOpen={setOpenId} />}
          {data.leasesDue > 0 && (
            <Link to="/leases?due=1" className="flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm font-medium text-amber-900">
              {data.leasesDue} hợp đồng thuê tháng cần xử lý hóa đơn hoặc thu tiền
              <span className="shrink-0 underline">Xem ngay</span>
            </Link>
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

          {resolve.error && <ErrorBlock error={resolve.error} />}
          {conflictQuery.isLoading && <LoadingBlock />}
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

          <div className="grid gap-4 sm:gap-6 xl:grid-cols-2">
            <TodayList title="Khách đến hôm nay" bookings={data.arrivals} onOpen={setOpenId} />
            <TodayList title="Khách đi hôm nay" bookings={data.departures} onOpen={setOpenId} />
          </div>
        </div>
      )}
      <BookingDialog open={!!openId} bookingId={openId} onClose={() => setOpenId(null)} />
    </>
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

/** Bảng từng tòa: phòng có khách, khách đến/đi hôm nay, doanh thu và công suất tháng này. */
function PropertyOverview({ rows, month, onSelect }: {
  rows: PropertyToday[];
  month?: PropertyRevenue[];
  onSelect: (propertyId: string) => void;
}) {
  const revenue = new Map(month?.map((r) => [r.key, r]));
  const sort = useTableSort(rows, {
    'Tòa': (r) => r.propertyName,
    'Có khách': (r) => r.inHouseCount,
    'Đến': (r) => r.arrivals,
    'Đi': (r) => r.departures,
    'Doanh thu': (r) => revenue.get(r.propertyId)?.revenue,
    'Công suất': (r) => revenue.get(r.propertyId)?.occupancy,
  });
  const muted = (value: number) => (value ? undefined : 'text-muted-foreground');
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b py-3">
        <CardTitle>Theo tòa ({rows.length})</CardTitle>
        <CardDescription>Có khách, đến, đi tính hôm nay; doanh thu, công suất tính tháng này. Bấm vào một tòa để xem riêng tòa đó trên mọi trang.</CardDescription>
      </CardHeader>
      <Table>
        <TableHeader>
          <TableRow>
            {sort.header('Tòa', 'pl-4 text-left')}
            {sort.header('Có khách', 'text-right')}
            {sort.header('Đến', 'hidden text-right sm:table-cell')}
            {sort.header('Đi', 'hidden text-right sm:table-cell')}
            {sort.header('Doanh thu', 'pr-4 text-right md:pr-2')}
            {sort.header('Công suất', 'hidden pr-4 text-right md:table-cell')}
          </TableRow>
        </TableHeader>
        <TableBody>
          {sort.rows.map((r) => {
            const m = revenue.get(r.propertyId);
            return (
              <TableRow key={r.propertyId} className="cursor-pointer" onClick={() => onSelect(r.propertyId)}>
                <TableCell className="py-2.5 pl-4 whitespace-normal">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <button type="button" className="text-left font-medium wrap-anywhere hover:text-primary hover:underline"
                      onClick={(event) => { event.stopPropagation(); onSelect(r.propertyId); }}>
                      {r.propertyName}
                    </button>
                    {r.leasesDue > 0 && <Pill tone="amber">{r.leasesDue} hợp đồng cần thu</Pill>}
                  </div>
                  <div className="text-xs text-muted-foreground sm:hidden">Đến {r.arrivals} · Đi {r.departures}</div>
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  <span className={muted(r.inHouseCount)}>{r.inHouseCount}</span>
                  <span className="text-muted-foreground"> / {r.activeRoomCount}</span>
                </TableCell>
                <TableCell className={`hidden text-right tabular-nums sm:table-cell ${muted(r.arrivals) ?? ''}`}>{r.arrivals}</TableCell>
                <TableCell className={`hidden text-right tabular-nums sm:table-cell ${muted(r.departures) ?? ''}`}>{r.departures}</TableCell>
                <TableCell className="pr-4 text-right tabular-nums md:pr-2">
                  {m ? formatVND(m.revenue) : '—'}
                  {m && m.roomNightsAvailable > 0 && (
                    <div className="text-xs text-muted-foreground md:hidden">Công suất {formatPercent(m.occupancy)}</div>
                  )}
                </TableCell>
                <TableCell className="hidden pr-4 text-right tabular-nums md:table-cell">
                  {m && m.roomNightsAvailable > 0 ? formatPercent(m.occupancy) : '—'}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Card>
  );
}

function TodayList({ title, bookings, onOpen }: { title: string; bookings: Booking[]; onOpen: (id: string) => void }) {
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b py-3">
        <CardTitle>
          {title} <span className="text-muted-foreground">({bookings.length})</span>
        </CardTitle>
      </CardHeader>
      {bookings.length === 0 ? <EmptyState title="Không có" /> : <BookingList bookings={bookings} onOpen={onOpen} />}
    </Card>
  );
}
