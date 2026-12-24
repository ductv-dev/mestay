import {
  addDays, addLeaseMonths, diffDays, isValidIsoDate, MAX_AVAILABILITY_NIGHTS, RENTAL_LABELS,
  type AvailabilityProperty, type AvailableRoom,
} from '@mestay/shared';
import { Copy, Share2 } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { BookingDialog, type BookingDefaults } from '@/components/BookingDialog';
import { LeaseEditor } from '@/components/LeaseForms';
import { AppDialog } from '@/components/common/app-dialog';
import { FormField } from '@/components/common/form';
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, Panel, Pill, Spinner } from '@/components/common/page';
import { PropertySelect } from '@/components/common/property-select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { availabilityMessage, bookingAction, filterByGuests } from '@/lib/availability';
import { formatDate, formatVND } from '@/lib/format';
import { useAvailability, useProperties } from '@/lib/queries';
import { useTodayIso } from '@/lib/sync';
import { cn } from '@/lib/utils';

type Stay = BookingDefaults & { roomName: string; checkIn: string; checkOut: string };

export function AvailabilityPage() {
  const today = useTodayIso();
  const { data: allProperties = [] } = useProperties();
  // Mở từ lịch kín phòng ở Tổng quan: ?checkIn=YYYY-MM-DD&propertyId=…
  const [params] = useSearchParams();
  const [initialCheckIn] = useState(() => {
    const value = params.get('checkIn');
    return value && isValidIsoDate(value) && value >= today ? value : today;
  });
  const [checkIn, setCheckIn] = useState(initialCheckIn);
  const [checkOut, setCheckOut] = useState(() => addDays(initialCheckIn, 1));
  const [guestInput, setGuestInput] = useState('');
  const [chosenProperty, setPropertyId] = useState(() => params.get('propertyId') ?? '');
  // Bỏ tòa trên đường dẫn nếu không thuộc danh sách được xem.
  const propertyId = allProperties.some((p) => p.id === chosenProperty) ? chosenProperty : '';
  const [choice, setChoice] = useState<Stay | null>(null);
  const [booking, setBooking] = useState<Stay | null>(null);
  const [lease, setLease] = useState<Stay | null>(null);

  const datesValid = isValidIsoDate(checkIn) && isValidIsoDate(checkOut);
  const nights = datesValid ? diffDays(checkIn, checkOut) : 0;
  const error = !datesValid ? 'Chọn ngày đến và ngày đi'
    : nights <= 0 ? 'Ngày đi phải sau ngày đến'
    : nights > MAX_AVAILABILITY_NIGHTS ? `Tối đa ${MAX_AVAILABILITY_NIGHTS} đêm` : null;
  const guests = Math.min(Math.max(Math.floor(Number(guestInput)) || 0, 0), 50);
  const query = useAvailability(checkIn, checkOut, propertyId || undefined, !error);
  const presets = datesValid ? [
    ['1 đêm', addDays(checkIn, 1)], ['2 đêm', addDays(checkIn, 2)], ['3 đêm', addDays(checkIn, 3)],
    ['1 tuần', addDays(checkIn, 7)], ['1 tháng', addLeaseMonths(checkIn, 1)],
  ] as const : [];

  function changeCheckIn(value: string) {
    setCheckIn(value);
    // Giữ nguyên số đêm khi đổi ngày đến.
    if (isValidIsoDate(value)) setCheckOut(addDays(value, nights > 0 ? nights : 1));
  }

  function book(property: AvailabilityProperty, room: AvailableRoom) {
    const stay: Stay = { propertyId: property.id, roomId: room.id, roomName: `${property.name} · Phòng ${room.name}`, checkIn, checkOut };
    const action = bookingAction(room.rentalMode, nights);
    if (action === 'monthly') setLease(stay);
    else if (action === 'choice') setChoice(stay);
    else if (action === 'daily') setBooking(stay);
  }

  return (
    <>
      <PageHeader title="Tìm phòng trống" description="Phòng trống trong cả khoảng ngày, đã trừ booking, hợp đồng thuê tháng và phòng đang khóa." />
      <Panel className="mb-4 p-4 sm:mb-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <FormField label="Ngày đến">
            <Input type="date" className="max-md:h-11" value={checkIn} onChange={(event) => changeCheckIn(event.target.value)} />
          </FormField>
          <FormField label={nights > 0 ? `Ngày đi · ${nights} đêm` : 'Ngày đi'}>
            <Input type="date" className="max-md:h-11" value={checkOut} min={datesValid ? addDays(checkIn, 1) : undefined}
              onChange={(event) => setCheckOut(event.target.value)} />
          </FormField>
          <FormField label="Số khách">
            <Input type="number" inputMode="numeric" min={1} max={50} placeholder="Bất kỳ" className="max-md:h-11"
              value={guestInput} onChange={(event) => setGuestInput(event.target.value)} />
          </FormField>
          {allProperties.length > 1 && (
            <FormField label="Tòa" htmlFor="availability-property">
              <PropertySelect id="availability-property" className="w-full" triggerClassName="max-md:h-11" value={propertyId}
                onChange={setPropertyId} properties={allProperties.filter((p) => p.isActive)} />
            </FormField>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Chọn nhanh số đêm">
          {presets.map(([label, date]) => (
            <Button key={label} type="button" size="sm" variant={checkOut === date ? 'default' : 'outline'}
              aria-pressed={checkOut === date} className="max-md:h-9" onClick={() => setCheckOut(date)}>
              {label}
            </Button>
          ))}
        </div>
      </Panel>

      {error ? (
        <p role="alert" className="text-sm font-medium text-destructive">{error}</p>
      ) : query.error ? (
        <ErrorBlock error={query.error} />
      ) : !query.data ? (
        <LoadingBlock />
      ) : (
        <Results properties={query.data.properties} roomCount={query.data.roomCount} result={query.data} guests={guests}
          loading={query.isPlaceholderData} fetching={query.isFetching} onBook={book} />
      )}

      {choice && (
        <AppDialog open title="Chọn hình thức thuê" onClose={() => setChoice(null)}
          description={`${choice.roomName} · ${formatDate(choice.checkIn)} → ${formatDate(choice.checkOut)}`}>
          <div className="grid gap-2">
            <Button size="lg" onClick={() => { setBooking(choice); setChoice(null); }}>Thuê ngày</Button>
            <Button size="lg" variant="outline" onClick={() => { setLease(choice); setChoice(null); }}>Thuê tháng</Button>
          </div>
        </AppDialog>
      )}
      {lease && <LeaseEditor defaults={lease} onClose={() => setLease(null)} />}
      <BookingDialog open={!!booking} defaults={booking ?? undefined} onClose={() => setBooking(null)} />
    </>
  );
}

function Results({ properties, roomCount, result, guests, loading, fetching, onBook }: {
  properties: AvailabilityProperty[];
  roomCount: number;
  result: { checkIn: string; checkOut: string; nights: number };
  guests: number;
  loading: boolean;
  fetching: boolean;
  onBook: (property: AvailabilityProperty, room: AvailableRoom) => void;
}) {
  const shown = filterByGuests(properties, guests);
  const free = shown.reduce((sum, p) => sum + p.rooms.length, 0);
  const hidden = properties.reduce((sum, p) => sum + p.rooms.length, 0) - free;
  const withRooms = shown.filter((p) => p.rooms.length);
  const full = shown.filter((p) => !p.rooms.length);
  const message = () => availabilityMessage(result, shown, guests);
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator;

  async function copy() {
    try {
      await navigator.clipboard.writeText(message());
      toast.success('Đã sao chép danh sách phòng trống');
    } catch {
      toast.error('Không sao chép được. Hãy thử lại.');
    }
  }

  async function share() {
    try {
      await navigator.share({ text: message() });
    } catch (error) {
      if ((error as Error).name !== 'AbortError') toast.error('Không chia sẻ được. Hãy dùng Sao chép.');
    }
  }

  return (
    <div className={cn('space-y-4 transition-opacity', loading && 'opacity-60')} aria-busy={fetching}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm" role="status">
          <b className="text-base">{free}</b> / {roomCount} phòng trống · {result.nights} đêm
          ({formatDate(result.checkIn)} → {formatDate(result.checkOut)})
          {hidden > 0 && <span className="text-muted-foreground"> · ẩn {hidden} phòng ít hơn {guests} khách</span>}
          {fetching && <Spinner className="ml-2 inline" />}
        </p>
        {free > 0 && (
          <div className="flex gap-2 max-sm:w-full">
            <Button variant="outline" className="max-sm:h-11 max-sm:flex-1" onClick={copy}><Copy /> Sao chép danh sách</Button>
            {canShare && (
              <Button variant="outline" size="icon" className="max-sm:size-11" aria-label="Chia sẻ danh sách" onClick={share}><Share2 /></Button>
            )}
          </div>
        )}
      </div>

      {free === 0 ? (
        <Panel>
          <EmptyState title="Không còn phòng trống phù hợp"
            description={hidden > 0 ? `Có ${hidden} phòng trống nhưng ít chỗ hơn ${guests} khách.` : 'Thử đổi ngày, rút ngắn số đêm hoặc chọn tòa khác.'} />
        </Panel>
      ) : (
        withRooms.map((property) => (
          <Panel key={property.id}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
              <h2 className="font-medium">{property.name}</h2>
              <span className="text-sm text-muted-foreground">
                {property.readOnly && <Pill className="mr-2">Chỉ xem</Pill>}
                {property.rooms.length} / {property.roomCount} trống
              </span>
            </div>
            <ul className="divide-y">
              {property.rooms.map((room) => (
                <li key={room.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                      Phòng {room.name}
                      {room.rentalMode !== 'flexible' && <Pill tone="blue">{RENTAL_LABELS[room.rentalMode]}</Pill>}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      {[room.floor != null && `Tầng ${room.floor}`, room.capacity != null ? `${room.capacity} khách` : 'Chưa nhập sức chứa']
                        .filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <div className="shrink-0 text-right text-sm tabular-nums">
                    {room.basePrice != null ? (
                      <>
                        <div className="font-medium">{formatVND(room.basePrice)}<span className="text-muted-foreground">/đêm</span></div>
                        {result.nights > 1 && <div className="text-xs text-muted-foreground">{formatVND(room.basePrice * result.nights)} / {result.nights} đêm</div>}
                      </>
                    ) : (
                      <span className="text-muted-foreground">Chưa có giá</span>
                    )}
                  </div>
                  {!property.readOnly && (
                    <Button className="shrink-0 max-md:h-11" disabled={loading || !bookingAction(room.rentalMode, result.nights)}
                      title={bookingAction(room.rentalMode, result.nights) ? undefined : 'Phòng chỉ nhận thuê ngày, tối đa 365 đêm mỗi booking'}
                      onClick={() => onBook(property, room)}>Đặt</Button>
                  )}
                </li>
              ))}
            </ul>
          </Panel>
        ))
      )}
      {free > 0 && full.length > 0 && (
        <p className="text-sm text-muted-foreground">Hết phòng phù hợp: {full.map((p) => p.name).join(', ')}</p>
      )}
    </div>
  );
}
