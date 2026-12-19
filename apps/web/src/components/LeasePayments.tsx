import { PAYMENT_LABELS, PAYMENT_METHODS } from '@mestay/shared';
import { useState } from 'react';
import { AppDialog } from '@/components/common/app-dialog';
import { EmptyState, ErrorBlock, LoadingBlock, Pill } from '@/components/common/page';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { formatDate, formatDateTime, formatVND } from '@/lib/format';
import { useLeasePayments, useProperties } from '@/lib/queries';
import { useTodayIso } from '@/lib/sync';

export function LeasePayments({ propertyId, onClose }: { propertyId: string; onClose: () => void }) {
  const today = useTodayIso();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [property, setProperty] = useState(propertyId);
  const [method, setMethod] = useState('');
  const [search, setSearch] = useState('');
  const properties = useProperties();
  const query = useLeasePayments(month, property);
  const term = search.trim().toLowerCase();
  const payments = (query.data ?? []).filter((row) =>
    (!method || (row.paymentMethod ?? 'unknown') === method) &&
    [row.roomName, row.guestName, row.number, row.paymentReference, row.collectedBy].some((value) =>
      value?.toLowerCase().includes(term)),
  );
  const sums = new Map<string, number>();
  for (const row of payments) {
    const label = row.paymentMethod ? PAYMENT_LABELS[row.paymentMethod] : 'Chưa có phương thức';
    sums.set(label, (sums.get(label) ?? 0) + row.total);
  }
  return (
    <AppDialog open size="lg" title="Đối soát thu tiền" description="Theo tháng thực thu, gồm tiền phòng, điện, nước và dịch vụ sau giảm giá."
      onClose={onClose} footer={<Button variant="outline" onClick={onClose}>Đóng</Button>}>
      <div className="grid grid-cols-2 gap-2">
        <Input type="month" aria-label="Tháng thu" value={month} onChange={(event) => event.target.value && setMonth(event.target.value)} />
        <NativeSelect className="w-full min-w-0" aria-label="Tòa đối soát" value={property} onChange={(event) => setProperty(event.target.value)}>
          <NativeSelectOption value="">Tất cả tòa</NativeSelectOption>
          {properties.data?.map((item) => <NativeSelectOption key={item.id} value={item.id}>{item.name}</NativeSelectOption>)}
        </NativeSelect>
        <NativeSelect className="col-span-2 w-full" aria-label="Phương thức thu" value={method} onChange={(event) => setMethod(event.target.value)}>
          <NativeSelectOption value="">Mọi phương thức</NativeSelectOption>
          {PAYMENT_METHODS.map((key) => <NativeSelectOption key={key} value={key}>{PAYMENT_LABELS[key]}</NativeSelectOption>)}
          <NativeSelectOption value="unknown">Chưa có phương thức</NativeSelectOption>
        </NativeSelect>
        <Input className="col-span-2" type="search" placeholder="Mã giao dịch, hóa đơn, phòng, khách, người thu…"
          value={search} onChange={(event) => setSearch(event.target.value)} />
      </div>
      {query.error ? <ErrorBlock error={query.error} /> : query.isLoading ? <LoadingBlock /> : !payments.length
        ? <EmptyState title="Không có khoản thu phù hợp" /> : <>
          <div className="mt-4 space-y-1 rounded-xl bg-muted p-3 text-sm tabular-nums">
            <div className="flex flex-wrap justify-between gap-1 text-base font-semibold">
              <span>Đã thu · {payments.length} hóa đơn</span>
              <span>{formatVND(payments.reduce((sum, row) => sum + row.total, 0))}</span>
            </div>
            {[...sums].map(([label, total]) => (
              <div key={label} className="flex justify-between gap-1"><span>{label}</span>{formatVND(total)}</div>
            ))}
          </div>
          <ul className="divide-y">
            {payments.map((row) => (
              <li key={row.number} className="space-y-1 break-words py-3 text-sm">
                <div className="flex flex-wrap justify-between gap-2 font-medium">
                  <span>{row.propertyName} · {row.roomName} · {row.guestName}</span>
                  <span>{formatVND(row.total)}</span>
                </div>
                <div className="text-xs text-muted-foreground">{row.number} · {formatDate(row.start)} – {formatDate(row.lastDay)}</div>
                <div className="flex flex-wrap items-center gap-2">
                  <Pill tone="green">{row.paymentMethod ? PAYMENT_LABELS[row.paymentMethod] : 'Chưa có phương thức'}</Pill>
                  {formatDateTime(row.paidAt)} {row.collectedBy && `· ${row.collectedBy}`}
                </div>
                {row.paymentReference && <div>{row.paymentReference}</div>}
              </li>
            ))}
          </ul>
        </>}
    </AppDialog>
  );
}
