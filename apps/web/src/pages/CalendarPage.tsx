import { addDays, diffDays, eachDay, STATUS_LABELS, todayIso, type CalendarBooking } from '@mestay/shared';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { BookingDialog, type BookingDefaults } from '@/components/BookingDialog';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/form';
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, Spinner } from '@/components/ui/misc';
import { cn } from '@/lib/cn';
import { formatShortDate, isWeekend, weekday } from '@/lib/format';
import { useCalendar, useChannels, useProperties } from '@/lib/queries';

const CELL = 44; // px mỗi ngày
const ROOM_COL = 152; // px cột tên phòng

export function CalendarPage() {
  const today = todayIso();
  const [from, setFrom] = useState(() => addDays(today, -2));
  const [days, setDays] = useState(21);
  const [propertyId, setPropertyId] = useState('');
  const to = addDays(from, days - 1);
  const { data, isLoading, isFetching, error } = useCalendar(from, to, propertyId || undefined);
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

  return (
    <>
      <PageHeader
        title="Lịch phòng"
        description="Tất cả booking từ mọi kênh trên một màn hình. Bấm ô trống để tạo booking."
        actions={
          <Button onClick={() => setDialog({ defaults: { checkIn: today } })}>
            <Plus className="size-4" /> Tạo booking
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-md border border-slate-300 bg-white shadow-sm">
          <button type="button" className="p-2 text-slate-600 hover:bg-slate-50" onClick={() => setFrom(addDays(from, -7))} aria-label="Lùi 1 tuần">
            <ChevronLeft className="size-4" />
          </button>
          <button type="button" className="border-x border-slate-200 px-3 py-1.5 text-sm font-medium hover:bg-slate-50" onClick={() => setFrom(addDays(today, -2))}>
            Hôm nay
          </button>
          <button type="button" className="p-2 text-slate-600 hover:bg-slate-50" onClick={() => setFrom(addDays(from, 7))} aria-label="Tới 1 tuần">
            <ChevronRight className="size-4" />
          </button>
        </div>
        <Select className="w-auto" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={14}>14 ngày</option>
          <option value={21}>21 ngày</option>
          <option value={31}>31 ngày</option>
        </Select>
        <Select className="w-auto" value={propertyId} onChange={(e) => setPropertyId(e.target.value)}>
          <option value="">Tất cả tòa</option>
          {properties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
        {isFetching && <Spinner />}
        <Legend />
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
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <div style={{ width: ROOM_COL + dates.length * CELL }}>
              {/* Hàng tiêu đề ngày */}
              <div className="sticky top-0 z-20 flex border-b border-slate-200 bg-white">
                <div className="sticky left-0 z-30 shrink-0 border-r border-slate-200 bg-white" style={{ width: ROOM_COL }} />
                {dates.map((d) => (
                  <div
                    key={d}
                    className={cn(
                      'shrink-0 border-r border-slate-100 py-1.5 text-center text-xs',
                      isWeekend(d) && 'bg-slate-50',
                      d === today && 'bg-brand-50 font-semibold text-brand-800',
                    )}
                    style={{ width: CELL }}
                  >
                    <div className="text-slate-500">{weekday(d)}</div>
                    <div>{formatShortDate(d)}</div>
                  </div>
                ))}
              </div>

              {data.properties.map((property) => (
                <div key={property.id}>
                  <div className="flex border-b border-slate-200 bg-slate-100/80">
                    <div className="sticky left-0 z-10 truncate bg-slate-100 px-3 py-1.5 text-xs font-semibold tracking-wide text-slate-600 uppercase" style={{ width: ROOM_COL }}>
                      {property.name}
                      {property.readOnly && <span className="ml-1 font-normal normal-case">(chỉ xem)</span>}
                    </div>
                  </div>
                  {property.rooms.map((room) => (
                    <div key={room.id} className="relative flex h-10 border-b border-slate-100">
                      <div className="sticky left-0 z-10 flex shrink-0 items-center border-r border-slate-200 bg-white px-3" style={{ width: ROOM_COL }}>
                        <span className="text-sm font-medium">{room.name}</span>
                      </div>
                      {dates.map((d) => (
                        <button
                          key={d}
                          type="button"
                          title={`Tạo booking phòng ${room.name} ngày ${formatShortDate(d)}`}
                          disabled={property.readOnly}
                          onClick={() => setDialog({ defaults: { roomId: room.id, checkIn: d } })}
                          className={cn(
                            'shrink-0 border-r border-slate-100 hover:bg-brand-50 disabled:hover:bg-transparent',
                            isWeekend(d) && 'bg-slate-50/70',
                            d === today && 'bg-brand-50/60',
                          )}
                          style={{ width: CELL }}
                        />
                      ))}
                      {(byRoom.get(room.id) ?? []).map((b) => (
                        <BookingBar key={b.id} booking={b} from={from} days={dates.length} onClick={() => setDialog({ bookingId: b.id })} />
                      ))}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}

      <BookingDialog
        open={!!dialog}
        bookingId={dialog?.bookingId ?? null}
        defaults={dialog?.defaults}
        onClose={() => setDialog(null)}
      />
    </>
  );
}

function BookingBar({ booking, from, days, onClick }: { booking: CalendarBooking; from: string; days: number; onClick: () => void }) {
  // Thanh bắt đầu giữa ô ngày đến và kết thúc giữa ô ngày đi (giống lịch khách sạn).
  const start = Math.max(diffDays(from, booking.checkIn) + 0.5, 0);
  const end = Math.min(diffDays(from, booking.checkOut) + 0.5, days);
  if (end <= 0 || start >= days) return null;
  const isBlock = booking.kind === 'block';
  const channelName = booking.channel?.name ?? 'Khóa phòng';
  const label = isBlock ? 'Khóa phòng' : (booking.guestName ?? channelName);
  const tentative = booking.status === 'tentative';
  const color = booking.channel?.color ?? '#64748b';

  return (
    <button
      type="button"
      onClick={onClick}
      title={[
        label,
        channelName,
        STATUS_LABELS[booking.status],
        `${booking.checkIn} → ${booking.checkOut}`,
        booking.pendingClosures ? `Chưa khóa lịch trên ${booking.pendingClosures} kênh` : null,
      ]
        .filter(Boolean)
        .join(' · ')}
      className={cn(
        'absolute top-1.5 bottom-1.5 z-[5] flex items-center gap-1 truncate rounded-md border px-2 text-left text-xs font-medium shadow-sm',
        isBlock
          ? 'border-slate-400 bg-[repeating-linear-gradient(45deg,#e2e8f0,#e2e8f0_6px,#f1f5f9_6px,#f1f5f9_12px)] text-slate-600'
          : tentative
            ? 'border-2 border-dashed bg-white text-slate-800'
            : 'border-black/10 text-white',
        booking.status === 'checked_out' && 'opacity-60',
        booking.hasConflict && 'ring-2 ring-red-500 ring-offset-1',
      )}
      style={{
        left: ROOM_COL + start * CELL + 1,
        width: (end - start) * CELL - 2,
        ...(isBlock ? {} : tentative ? { borderColor: color } : { backgroundColor: color }),
      }}
    >
      {booking.pendingClosures > 0 && (
        <span className="size-2 shrink-0 rounded-full bg-amber-400 ring-1 ring-white" aria-label="Chưa khóa lịch kênh khác" />
      )}
      <span className="truncate">{label}</span>
    </button>
  );
}

function Legend() {
  const { data: channels = [] } = useChannels();
  return (
    <div className="ml-auto hidden flex-wrap items-center gap-3 text-xs text-slate-600 md:flex">
      {channels
        .filter((c) => c.enabled)
        .map((c) => (
          <span key={c.id} className="flex items-center gap-1.5">
            <span className="size-3 rounded-sm" style={{ backgroundColor: c.color }} />
            {c.name}
          </span>
        ))}
      <span className="flex items-center gap-1.5">
        <span className="size-3 rounded-sm border border-slate-400 bg-slate-200" /> Khóa phòng
      </span>
      <span className="flex items-center gap-1.5">
        <span className="size-3 rounded-sm border-2 border-dashed border-slate-500" /> Giữ chỗ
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
