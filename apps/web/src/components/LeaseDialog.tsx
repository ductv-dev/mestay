import { diffDays, type LeaseDetail, type LeasePeriod } from '@mestay/shared';
import { CalendarPlus, Check, Pencil, Zap } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ActionButton } from '@/components/common/action-button';
import { AppDialog } from '@/components/common/app-dialog';
import { ClosureChecklist } from '@/components/common/closure-checklist';
import { useConfirm } from '@/components/common/confirm';
import { ErrorBlock, InfoList, LoadingBlock, Pill } from '@/components/common/page';
import { Button } from '@/components/ui/button';
import { formatDate, formatDateTime, formatNumber, formatVND } from '@/lib/format';
import { useBooking, useLease, useSaveLease, useSetClosure } from '@/lib/queries';
import { useTodayIso } from '@/lib/sync';
import { BillEditor, ChargeLines, LeaseEditor, PeriodEditor, TermEditor } from './LeaseForms';

export function LeaseDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const query = useLease(id);
  if (!query.data || query.error) {
    return (
      <AppDialog open title="Hợp đồng thuê tháng" onClose={onClose}>
        {query.error ? <ErrorBlock error={query.error} /> : <LoadingBlock />}
      </AppDialog>
    );
  }
  return <LeaseView lease={query.data} onClose={onClose} />;
}

function LeaseView({ lease, onClose }: { lease: LeaseDetail; onClose: () => void }) {
  const [editor, setEditor] = useState<'edit' | 'extend' | 'shorten' | { period: LeasePeriod; bill: boolean } | null>(null);
  const today = useTodayIso();
  const { confirm, element } = useConfirm();
  const { id, version, periods, contact, prices, readOnly } = lease;
  const booking = useBooking(id);
  const closure = useSetClosure();
  const save = useSaveLease();
  const busy = save.isPending || closure.isPending;
  const closeEditor = () => setEditor(null);
  const outstanding = periods.filter((period) => !period.paidAt && period.end <= today);
  const upcoming = periods.filter((period) => period.end > today);
  const paid = periods.filter((period) => period.paidAt).reverse();
  const lastBilled = periods.filter((period) => period.total !== null).at(-1);
  const fullMonths = periods.filter((period) => period.end === period.fullEnd).length;
  const extraDays = periods.reduce((sum, period) =>
    sum + (period.end === period.fullEnd ? 0 : diffDays(period.start, period.end)), 0);
  const duration = [fullMonths && `${fullMonths} tháng`, extraDays && `${extraDays} ngày`].filter(Boolean).join(' ');
  const balance = outstanding.reduce((sum, period) => sum + (period.total ?? 0), 0);

  async function cancelLease() {
    const reason = await confirm({
      title: 'Hủy hợp đồng thuê tháng?',
      description: 'Phòng sẽ được mở lại trên lịch. Chủ đầu tư có thể khôi phục trong Booking đã xóa.',
      confirmText: 'Hủy hợp đồng', destructive: true, reason: true,
    });
    if (reason === null) return;
    save.mutate({ id, body: { action: 'cancel', version, reason } }, { onSuccess: onClose });
  }

  async function payment(period: LeasePeriod) {
    const markPaid = !period.paidAt;
    const result = await confirm({
      title: markPaid ? 'Xác nhận đã thu đủ tiền?' : 'Chuyển kỳ này về chưa thu?',
      description: `${formatDate(period.start)} → ${formatDate(period.end)} · ${formatVND(period.total!)}`,
      confirmText: markPaid ? 'Đã thu đủ' : 'Chuyển về chưa thu', destructive: !markPaid,
    });
    if (result === null) return;
    save.mutate({ id, body: { action: 'payment', version, start: period.start, paid: markPaid } }, {
      onSuccess: () => toast.success(markPaid ? 'Đã ghi nhận thanh toán' : 'Đã chuyển về chưa thu'),
    });
  }

  if (!readOnly && editor === 'edit') return <LeaseEditor lease={lease} onClose={closeEditor} />;
  if (!readOnly && (editor === 'shorten' || editor === 'extend')) {
    return <TermEditor lease={lease} shorten={editor === 'shorten'} onClose={closeEditor} />;
  }
  if (!readOnly && editor && typeof editor !== 'string') {
    const Editor = editor.bill ? BillEditor : PeriodEditor;
    return <Editor lease={lease} period={editor.period} onClose={closeEditor} />;
  }

  function periodRow(period: LeasePeriod) {
    const { start, end, total, startMeter, endMeter, paidAt } = period;
    return (
      <li className="space-y-2 py-3 text-sm" key={start}>
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="font-medium tabular-nums">{formatDate(start)} → {formatDate(end)}</span>
          {paidAt ? <Pill tone="green">Đã thu</Pill> : total !== null ? <Pill tone="amber">Chưa thu</Pill>
            : end <= today ? <Pill tone="red">Chưa chốt</Pill> : <Pill>Chưa đến hạn</Pill>}
        </div>
        {total !== null ? (
          <details>
            <summary className="cursor-pointer py-1 text-primary">
              <span className="font-semibold">{formatVND(total)}</span> · Xem chi tiết
            </summary>
            <div className="my-2 text-xs text-muted-foreground">
              Điện {formatNumber(startMeter!)} → {formatNumber(endMeter!)} kWh
              {paidAt && ` · Thu lúc ${formatDateTime(paidAt)}`}
            </div>
            <ChargeLines prices={period.prices} people={period.people} startMeter={startMeter!} endMeter={endMeter!} />
            {!readOnly && paidAt && (
              <Button variant="ghost" className="mt-2" onClick={() => payment(period)}>Hoàn tác đã thu</Button>
            )}
          </details>
        ) : (
          <p className="text-muted-foreground">
            Phòng {formatVND(period.prices.rent)} · {startMeter === null ? 'Chờ chỉ số kỳ trước' : `Điện đầu kỳ ${formatNumber(startMeter)} kWh`}
          </p>
        )}
        {!readOnly && !paidAt && (
          <div className="flex flex-wrap gap-2">
            {end <= today && startMeter !== null && (
              <Button variant={total === null ? 'default' : 'outline'} size="lg" onClick={() => setEditor({ period, bill: true })}>
                <Zap /> {total === null ? 'Nhập số điện' : 'Sửa kỳ này'}
              </Button>
            )}
            {total === null && (
              <Button variant="outline" size="lg" onClick={() => setEditor({ period, bill: false })}>Đặt giá kỳ này</Button>
            )}
            {total !== null && (
              <ActionButton size="lg" loading={save.isPending}
                onClick={() => payment(period)}><Check /> Đã thu đủ</ActionButton>
            )}
          </div>
        )}
      </li>
    );
  }

  return (
    <AppDialog open title={`${lease.propertyName} · Phòng ${lease.roomName}`}
      description={`${formatDate(lease.checkIn)} → ${formatDate(lease.checkOut)} · ${duration}${readOnly ? ' · Chỉ xem' : ''}`}
      onClose={onClose} busy={busy} size="lg"
      footer={<>
        {save.error && <ErrorBlock error={save.error} />}
        <Button disabled={busy} variant="outline" onClick={onClose}>Đóng</Button>
        {!readOnly && <Button disabled={busy} onClick={() => setEditor('extend')}><CalendarPlus /> Gia hạn</Button>}
      </>}>
      {element}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 break-words">
            <h3 className="font-semibold">{contact.guestName}</h3>
            <p className="text-sm text-muted-foreground">{contact.guestPhone} · {contact.people} người</p>
          </div>
          {!readOnly && <Button variant="outline" onClick={() => setEditor('edit')}><Pencil /> Sửa hợp đồng</Button>}
        </div>
        {booking.data && booking.data.closures.length > 0 && (
          <ClosureChecklist booking={booking.data} disabled={readOnly || busy} setClosure={closure} />
        )}
        {outstanding.length > 0 && (
          <section className="rounded-xl border border-amber-300 px-3 pt-3">
            <h3 className="text-sm font-semibold">Cần thanh toán · {outstanding.length} kỳ</h3>
            {outstanding.some((period) => period.total !== null) && (
              <div className="text-sm text-amber-800">Đã chốt, chưa thu {formatVND(balance)}</div>
            )}
            <ul className="divide-y">{outstanding.map(periodRow)}</ul>
          </section>
        )}
        <details className="rounded-xl border">
          <summary className="cursor-pointer p-3 text-sm font-medium">Người ở và đơn giá · {formatVND(prices.rent)}/tháng</summary>
          <InfoList items={[
            ['WhatsApp', contact.whatsapp], ['Điện ban đầu', `${formatNumber(lease.initialMeter)} kWh`],
            ['Giá điện', `${formatVND(prices.electricityRate)}/kWh`],
            ['Nước', `${formatVND(prices.waterRate)}/${prices.waterPerPerson ? 'người' : 'phòng'}`],
            ['Dịch vụ', formatVND(prices.serviceFee)], ['Giảm giá', formatVND(prices.discount)],
            ...contact.occupants.map((person, index): [string, string] => [
              `Người ở ${index + 1}`, [person.name, person.phone, person.notes].filter(Boolean).join(' · '),
            ]),
            ['Ghi chú', contact.notes],
          ]} />
        </details>
        {upcoming.length > 0 && (
          <section className="rounded-xl border px-3 pt-3">
            <h3 className="text-sm font-semibold">Kỳ tiếp theo</h3>
            <ul>{periodRow(upcoming[0]!)}</ul>
            {upcoming.length > 1 && (
              <details>
                <summary className="cursor-pointer border-t py-3 text-sm text-primary">Xem thêm {upcoming.length - 1} kỳ</summary>
                <ul className="divide-y">{upcoming.slice(1).map(periodRow)}</ul>
              </details>
            )}
          </section>
        )}
        {paid.length > 0 && (
          <section className="rounded-xl border px-3 pt-3">
            <h3 className="text-sm font-semibold">Đã thu · {formatVND(paid.reduce((sum, period) => sum + period.total!, 0))}</h3>
            <ul className="divide-y">{paid.map(periodRow)}</ul>
          </section>
        )}
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            {lastBilled?.end !== lease.checkOut && <Button variant="outline" onClick={() => setEditor('shorten')}>Trả phòng sớm</Button>}
            {!lastBilled && <Button variant="destructive" onClick={cancelLease}>Hủy hợp đồng</Button>}
          </div>
        )}
      </div>
    </AppDialog>
  );
}
