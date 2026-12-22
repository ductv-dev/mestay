import { stayGrid, useListView } from '@/components/common/list-view';
import { useTableSort } from '@/components/common/table-sort';
import { addDays, diffDays, paymentTone, lastBillingDay, PAYMENT_NOTICE_DAYS, STAY_NOTICE_DAYS, type LeaseSummary } from '@mestay/shared';
import { ChevronRight, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { LeaseDialog } from '@/components/LeaseDialog';
import { LeaseEditor } from '@/components/LeaseForms';
import { LeasePayments } from '@/components/LeasePayments';
import { PaymentOptionsDialog } from '@/components/PaymentOptionsDialog';
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, Panel, Pill, StatCard } from '@/components/common/page';
import { SyncStatus } from '@/components/common/sync-status';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { useUser } from '@/lib/auth';
import { formatBillingPeriod, formatDate, formatVND } from '@/lib/format';
import { useLeases, useProperties, useRoomOptions } from '@/lib/queries';
import { useTodayIso } from '@/lib/sync';

const needsPayment = (lease: LeaseSummary) => lease.unpaidCount > 0 || lease.dueCount > 0 || lease.pendingCount > 0;

export function LeasesPage() {
  const view = useListView('leases');
  const query = useLeases();
  const user = useUser();
  const [paymentsOpen, setPaymentsOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const properties = useProperties();
  const options = useRoomOptions();
  const today = useTodayIso();
  const [params] = useSearchParams();
  const [propertyId, setPropertyId] = useState('');
  const [filter, setFilter] = useState(params.has('due') ? 'due' : 'current');
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState<string | null>(null);
  const canCreate = options.data?.some((property) => !property.readOnly && property.rooms.length);
  const leases = (query.data ?? []).filter((lease) => !propertyId || lease.propertyId === propertyId);
  const due = leases.filter(needsPayment);
  const current = leases.filter((lease) => lease.checkOut > today || needsPayment(lease));
  const expiresSoon = (lease: LeaseSummary) => lease.checkOut > today && lastBillingDay(lease.checkOut) <= addDays(today, STAY_NOTICE_DAYS);
  const paymentSoon = (lease: LeaseSummary) => !!lease.nextDue && lease.nextDue > today && lease.nextDue <= addDays(today, PAYMENT_NOTICE_DAYS);
  const expiring = current.filter(expiresSoon);
  const upcoming = current.filter(paymentSoon);
  const late = (lease: LeaseSummary) => !!lease.firstUnsettled && paymentTone(lease.firstUnsettled, today) === 'red';
  const overdue = leases.filter(late);
  const filtered = filter === 'late' ? overdue : filter === 'due' ? due : filter === 'current' ? current : filter === 'expiring' ? expiring
    : filter === 'upcoming' ? upcoming : leases;
  const visible = filtered.filter((lease) =>
    [lease.guestName, lease.roomName, lease.guestPhone].some((value) => value.toLowerCase().includes(search.trim().toLowerCase())),
  ).sort((first, second) => Number(late(second)) - Number(late(first)) || Number(needsPayment(second)) - Number(needsPayment(first))
    || (first.nextDue ?? first.checkOut).localeCompare(second.nextDue ?? second.checkOut));

  const sort = useTableSort(visible, {
    'Phòng': (item) => item.roomName, 'Người thuê': (item) => item.guestName, 'Ngày đến': (item) => item.checkIn,
    'Ngày đi': (item) => item.checkOut, 'Hạn thu': (item) => item.firstUnsettled, 'Còn thu': (item) => item.unpaidAmount,
  });

  return (
    <>
      <PageHeader title="Thuê tháng" description="Theo dõi hợp đồng, chốt điện và thu tiền theo kỳ."
        actions={<>
          {user.role === 'owner' && <Button variant="outline" size="lg" onClick={() => setOptionsOpen(true)}>Phương thức thu</Button>}
          {user.role === 'owner' && <Button variant="outline" size="lg" onClick={() => setPaymentsOpen(true)}>Đối soát thu tiền</Button>}
          {canCreate && <Button size="lg" onClick={() => setDialog('new')}><Plus /> Tạo hợp đồng</Button>}
        </>} />
      {query.error || properties.error || options.error ? <ErrorBlock error={query.error ?? properties.error ?? options.error} />
        : query.isLoading || options.isLoading ? <LoadingBlock /> : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <StatCard label="Đang thuê" value={leases.filter((lease) => lease.checkIn <= today && lease.checkOut > today).length} />
            <StatCard label="Cần lập hóa đơn" value={due.reduce((sum, lease) => sum + lease.dueCount, 0)} />
            <div className="col-span-2 md:col-span-1">
              <StatCard label="Còn thu sau khi chốt" value={formatVND(due.reduce((sum, lease) => sum + lease.unpaidAmount, 0))}
                hint={`${due.reduce((sum, lease) => sum + lease.pendingCount, 0)} hóa đơn chưa xác nhận`} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <NativeSelect className="w-full min-w-0 sm:w-auto" aria-label="Tòa" value={propertyId} onChange={(event) => setPropertyId(event.target.value)}>
              <NativeSelectOption value="">Tất cả tòa</NativeSelectOption>
              {properties.data?.map((property) => <NativeSelectOption key={property.id} value={property.id}>{property.name}</NativeSelectOption>)}
            </NativeSelect>
            <NativeSelect className="w-full sm:w-auto" aria-label="Lọc hợp đồng" value={filter} onChange={(event) => setFilter(event.target.value)}>
              <NativeSelectOption value="current">Đang theo dõi</NativeSelectOption>
              <NativeSelectOption value="late">Quá hạn từ 7 ngày ({overdue.length})</NativeSelectOption>
              <NativeSelectOption value="due">Cần thu ({due.length})</NativeSelectOption>
              <NativeSelectOption value="upcoming">Sắp đến kỳ ({upcoming.length})</NativeSelectOption>
              <NativeSelectOption value="expiring">Sắp hết hạn ({expiring.length})</NativeSelectOption>
              <NativeSelectOption value="all">Tất cả hợp đồng</NativeSelectOption>
            </NativeSelect>
            <div className="relative col-span-2 sm:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input type="search" className="pl-8" placeholder="Phòng, tên người thuê, SĐT…" value={search} onChange={(event) => setSearch(event.target.value)} />
            </div>
            <div className="col-span-2 flex min-w-0 gap-2 sm:ml-auto">
              {sort.picker('min-w-0 flex-1 sm:flex-none')}
              {view.toggle}
            </div>
          </div>
          <SyncStatus query={query} />
          <Panel>
            {!visible.length ? (
              <EmptyState title={filter === 'due' ? 'Không có kỳ cần thu' : 'Chưa có hợp đồng phù hợp'}
                description={!canCreate ? 'Để tạo hợp đồng, bạn cần quyền vận hành tòa có phòng đang hoạt động.'
                  : 'Chọn Tất cả hợp đồng để xem hoặc gia hạn cả hợp đồng đã kết thúc.'}
                action={!canCreate && <Button variant="outline" asChild><Link to="/properties">Tòa & phòng</Link></Button>} />
            ) : (
              <ul className={view.grid ? stayGrid : 'divide-y'}>
                {sort.rows.map((lease) => (
                  <li key={lease.id}>
                    <button type="button" onClick={() => setDialog(lease.id)}
                      className={view.grid
                        ? 'relative flex h-full w-full flex-col gap-3 rounded-xl p-4 text-left text-sm'
                        : 'grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-4 text-left text-sm hover:bg-muted/50 md:grid-cols-[1fr_1fr_1fr_auto]'}>
                      <div className={view.grid ? 'min-w-0 pr-5' : 'min-w-0'}>
                        <p className="text-xl leading-6 font-bold text-primary tabular-nums wrap-anywhere">{lease.roomName}</p>
                        <p className="font-medium text-muted-foreground wrap-anywhere">{lease.propertyName}</p>
                        <p className={view.grid ? 'mt-1 wrap-anywhere' : 'mt-1 truncate'}>{lease.guestName}{lease.guestPhone && ` · ${lease.guestPhone}`}</p>
                      </div>
                      <div className="col-start-1 text-muted-foreground md:col-start-auto">
                        <div>{formatBillingPeriod(lease.checkIn, lease.checkOut)}</div>
                        <div>{formatVND(lease.rent)}/tháng {lease.checkOut <= today && '· Hết hạn'}</div>
                      </div>
                      <div className={view.grid ? 'mt-auto flex flex-wrap gap-2 border-t pt-3' : 'col-start-1 flex flex-wrap gap-2 md:col-start-auto'}>
                        {expiresSoon(lease) && <Pill tone="amber">Hết hạn {formatDate(lastBillingDay(lease.checkOut))}</Pill>}
                        {lease.firstUnsettled && lease.firstUnsettled <= today && <Pill tone={paymentTone(lease.firstUnsettled, today)}>
                          {late(lease) ? `Quá hạn ${diffDays(lease.firstUnsettled, today)} ngày` : `Đến hạn ${formatDate(lease.firstUnsettled)}`}
                        </Pill>}
                        {paymentSoon(lease) && <Pill tone="blue">Đến kỳ {formatDate(lease.nextDue!)}</Pill>}
                        {lease.dueCount > 0 && <Pill tone={late(lease) ? 'red' : 'amber'}>{lease.dueCount} kỳ từ {formatDate(lease.nextDue!)}</Pill>}
                        {lease.pendingCount > 0 && <Pill tone="blue">{lease.pendingCount} hóa đơn chưa xác nhận</Pill>}
                        {lease.unpaidCount > 0 && <Pill tone={lease.firstUnsettled ? paymentTone(lease.firstUnsettled, today) : 'blue'}>
                          {lease.unpaidAmount ? `Còn thu ${formatVND(lease.unpaidAmount)}` : 'Chờ tất toán'}
                        </Pill>}
                        {!needsPayment(lease) && !paymentSoon(lease) && (lease.nextDue
                          ? <Pill tone="blue">Kỳ tới {formatDate(lease.nextDue)}</Pill>
                          : <Pill tone="green">Đã thu đủ</Pill>)}
                      </div>
                      <ChevronRight className={view.grid ? 'absolute top-5 right-4 size-4 text-muted-foreground'
                        : 'col-start-2 row-start-1 size-4 text-muted-foreground md:col-start-auto md:row-start-auto'} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
      {optionsOpen && user.role === 'owner' && (
        <PaymentOptionsDialog propertyId={propertyId} onClose={() => setOptionsOpen(false)} />
      )}
      {paymentsOpen && user.role === 'owner' && (
        <LeasePayments propertyId={propertyId} onClose={() => setPaymentsOpen(false)} />
      )}
      {dialog === 'new' ? <LeaseEditor defaults={{ propertyId }} onClose={() => setDialog(null)} /> : dialog && <LeaseDialog id={dialog} onClose={() => setDialog(null)} />}
    </>
  );
}
