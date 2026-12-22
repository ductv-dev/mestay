import { useTableSort } from '@/components/common/table-sort';
import { paymentEntries, PAYMENT_LABELS, PAYMENT_METHODS } from '@mestay/shared';
import { useState } from 'react';
import { AppDialog } from '@/components/common/app-dialog';
import { EmptyState, ErrorBlock, LoadingBlock, Pill } from '@/components/common/page';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { formatBillingPeriod, formatDate, formatDateTime, formatVND } from '@/lib/format';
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
  const sums = new Map<string, number>();
  const matches = (value?: string | null) => value?.toLowerCase().includes(term);
  const payments = (query.data ?? []).flatMap((row) => {
    const matchInvoice = [row.roomName, row.guestName, row.number, row.collectedBy].some(matches);
    const all = paymentEntries(row);
    const entries = all.filter((line) => (!method || (line.method ?? 'unknown') === method) &&
      (matchInvoice || [line.reference, line.label, line.account?.bank, line.account?.number, line.account?.beneficiary].some(matches)));
    if (!entries.length && (all.length || method || !matchInvoice)) return [];
    for (const line of entries) {
      const label = line.method ? PAYMENT_LABELS[line.method] : 'Chưa có phương thức';
      sums.set(label, (sums.get(label) ?? 0) + line.amount);
    }
    return [{ ...row, entries, amount: entries.reduce((sum, entry) => sum + entry.amount, 0) }];
  });
  const sort = useTableSort(payments, {
    'Thời điểm': (item) => item.paidAt, 'Số tiền': (item) => item.amount, 'Phòng': (item) => item.roomName,
    'Người thu': (item) => item.collectedBy,
  });
  return (
    <AppDialog open size="lg" title="Đối soát thu tiền" description="Thực thu theo tháng, đã trừ tiền trả lại hoặc hoàn cọc cho khách. Tiền chuyển kỳ sau chỉ tính một lần khi nhận."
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
        {sort.picker('col-span-2 w-full')}
        <Input className="col-span-2" type="search" placeholder="Giao dịch, tài khoản, hóa đơn, phòng, khách…"
          value={search} onChange={(event) => setSearch(event.target.value)} />
      </div>
      {query.error ? <ErrorBlock error={query.error} /> : query.isLoading ? <LoadingBlock /> : !payments.length
        ? <EmptyState title="Không có khoản thu phù hợp" /> : <>
          <div className="mt-4 space-y-1 rounded-xl bg-muted p-3 text-sm tabular-nums">
            <div className="flex flex-wrap justify-between gap-1 text-base font-semibold">
              <span>Đã thu · {payments.length} lần</span>
              <span>{formatVND(payments.reduce((sum, row) => sum + row.amount, 0))}</span>
            </div>
            {[...sums].map(([label, total]) => (
              <div key={label} className="flex justify-between gap-1"><span>{label}</span>{formatVND(total)}</div>
            ))}
          </div>
          <ul className="divide-y">
            {sort.rows.map((row, position) => (
              <li key={row.number + row.paidAt + position} className="space-y-1 break-words py-3 text-sm">
                <div className="flex flex-wrap justify-between gap-2 font-medium">
                  <span>{row.propertyName} · {row.roomName} · {row.guestName}</span>
                  <span>{formatVND(row.amount)}</span>
                </div>
                <div className="text-xs text-muted-foreground">
                  {row.stage === 'advance' && !row.issuedOn ? 'Chưa lập hóa đơn' : row.number} · {' '}
                  {row.stage === 'advance' && row.rentPeriod ? formatBillingPeriod(row.rentPeriod.start, row.rentPeriod.end)
                    : `${formatDate(row.start)} – ${formatDate(row.lastDay)}`}
                </div>
                <div>{row.stage === 'advance' ? 'Trả trước' : row.stage === 'partial' ? 'Thu một phần' : 'Tất toán'} · {formatDateTime(row.paidAt)} {row.collectedBy && `· ${row.collectedBy}`}</div>
                {row.entries.map((line, index) => (
                  <div key={index} className="space-y-1 rounded-lg bg-muted/50 p-2 wrap-anywhere">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <Pill tone={line.refund ? 'amber' : 'green'}>
                        {line.refund ? `Hoàn khách · ${PAYMENT_LABELS[line.method ?? 'cash']}` : line.method ? PAYMENT_LABELS[line.method] : 'Chưa có phương thức'}
                      </Pill>
                      {formatVND(line.amount)}
                    </div>
                    {line.label && <p>{line.label}</p>}
                    {line.account && <p>{line.account.bank} · {line.account.number} · {line.account.beneficiary}</p>}
                    {line.reference && <p>{line.reference}</p>}
                  </div>
                ))}
                {!!row.credit && <p>Tiền dư kỳ trước {formatVND(row.credit)}</p>}
                {!!row.collection?.forwarded && <p>Chuyển kỳ sau {formatVND(row.collection.forwarded)}</p>}
                {!!row.collection?.retained && <p>Chênh lệch {formatVND(row.collection.retained)}</p>}
                {!!row.collection?.waived && <p>Bỏ qua tiền lẻ {formatVND(row.collection.waived)}</p>}
              </li>
            ))}
          </ul>
        </>}
    </AppDialog>
  );
}
