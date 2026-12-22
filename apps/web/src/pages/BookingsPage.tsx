import { useListView } from '@/components/common/list-view';
import { endOfMonth, startOfMonth } from '@mestay/shared';
import { Plus, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BookingDialog } from '@/components/BookingDialog';
import { BookingList } from '@/components/BookingList';
import { ChannelIcon } from '@/components/common/channel-icon';
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader } from '@/components/common/page';
import { SyncStatus } from '@/components/common/sync-status';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { formatVND } from '@/lib/format';
import { useBookings, useChannels, useProperties } from '@/lib/queries';
import { useTodayIso } from '@/lib/sync';

export function BookingsPage() {
  const view = useListView('bookings');
  const [selectedMonth, setMonth] = useState('');
  const today = useTodayIso();
  const month = selectedMonth || today.slice(0, 7);
  const [propertyId, setPropertyId] = useState('');
  const [channelId, setChannelId] = useState('');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const term = q.trim();
  const searching = term !== search;
  useEffect(() => {
    if (!term) {
      setSearch('');
      return;
    }
    const timer = window.setTimeout(() => setSearch(term), 400);
    return () => window.clearTimeout(timer);
  }, [term]);
  const [dialog, setDialog] = useState<{ bookingId: string | null } | null>(null);

  const from = startOfMonth(`${month}-01`);
  const to = endOfMonth(from);
  const sync = useBookings({ from, to, propertyId, channelId, q: search || undefined }, !searching);
  const { data = [], isLoading, error } = sync;
  const { data: properties = [] } = useProperties();
  const { data: channels = [] } = useChannels();
  const selectedChannel = channels.find((c) => c.id === channelId);

  const reservations = data.filter((b) => b.kind === 'reservation');
  const total = reservations.reduce((s, b) => s + b.totalAmount, 0);

  return (
    <>
      <PageHeader
        title="Booking"
        description="Booking có ngày lưu trú nằm trong tháng đã chọn."
        actions={
          <Button size="lg" className="w-full sm:w-auto" disabled={isLoading} onClick={() => setDialog({ bookingId: null })}>
            <Plus /> Tạo booking
          </Button>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <Input
          type="month"
          className="col-span-2 sm:w-auto"
          value={month}
          onChange={(e) => e.target.value && setMonth(e.target.value)}
          aria-label="Tháng"
        />
        <NativeSelect className="w-full sm:w-auto" value={propertyId} onChange={(e) => setPropertyId(e.target.value)} aria-label="Tòa">
          <NativeSelectOption value="">Tất cả tòa</NativeSelectOption>
          {properties.map((p) => (
            <NativeSelectOption key={p.id} value={p.id}>
              {p.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <div className="relative min-w-0">
          {selectedChannel && <ChannelIcon channel={selectedChannel} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2" />}
          <NativeSelect
            className={selectedChannel ? 'w-full sm:w-auto [&>select]:pl-9' : 'w-full sm:w-auto'}
            value={channelId}
            onChange={(e) => setChannelId(e.target.value)}
            aria-label="Kênh"
          >
            <NativeSelectOption value="">Mọi kênh</NativeSelectOption>
            {channels.filter((c) => c.enabled).map((c) => (
              <NativeSelectOption key={c.id} value={c.id}>
                {c.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="col-span-2 flex min-w-0 gap-2 sm:flex-[1_1_19rem]">
          <div className="relative min-w-0 flex-1 sm:max-w-72">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              className="pl-8"
              placeholder="Tên khách, SĐT, mã đặt phòng…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <div className="ml-auto">{view.toggle}</div>
        </div>
      </div>

      {!searching && <SyncStatus query={sync} />}
      {searching ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock error={error} />
      ) : isLoading ? (
        <LoadingBlock />
      ) : (
        <Card className="gap-0 py-0">
          <div className="flex flex-wrap gap-x-6 gap-y-1 border-b px-4 py-3 text-sm text-muted-foreground">
            <span>
              <b className="text-foreground">{reservations.length}</b> booking theo ngày
            </span>
            <span>
              Tiền thuê ngày <b className="text-foreground">{formatVND(total)}</b>
            </span>
          </div>
          {data.length === 0 ? (
            <EmptyState title="Không có booking" description="Thử đổi tháng hoặc bộ lọc." />
          ) : (
            <BookingList grid={view.grid} bookings={data} onOpen={(id) => setDialog({ bookingId: id })} />
          )}
        </Card>
      )}
      <BookingDialog open={!!dialog} bookingId={dialog?.bookingId} defaults={{ propertyId }} onClose={() => setDialog(null)} />
    </>
  );
}
