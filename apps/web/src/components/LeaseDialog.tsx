import { availableCredit, diffDays, leaseDueDate, leaseDue, paymentEntries, PAYMENT_LABELS, type LeaseDetail, type LeasePeriod } from '@mestay/shared';
import { CalendarPlus, Check, FileText, Pencil, Zap } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ActionButton } from '@/components/common/action-button';
import { AppDialog } from '@/components/common/app-dialog';
import { ClosureChecklist } from '@/components/common/closure-checklist';
import { useConfirm } from '@/components/common/confirm';
import { ErrorBlock, InfoList, LoadingBlock, Pill } from '@/components/common/page';
import { Button } from '@/components/ui/button';
import { formatBillingPeriod, formatDate, formatDateTime, formatNumber, formatVND } from '@/lib/format';
import { languageNames } from '@/lib/lease-invoice';
import { useBooking, useLease, useSaveLease, useSetClosure } from '@/lib/queries';
import { useTodayIso } from '@/lib/sync';
import { AdvanceEditor, BillEditor, BillingRanges, ChargeLines, EarlyCheckoutEditor, LeaseEditor, PeriodEditor, TermEditor } from './LeaseForms';
import { InvoiceDialog } from './LeaseInvoice';
import { PaymentDialog } from './PaymentDialog';
import { ResidentDocuments } from './ResidentFields';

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
  const [editor, setEditor] = useState<'edit' | 'extend' | 'shorten' | 'advance' |
    { start: string; opening?: boolean; mode: 'prices' | 'bill' | 'payment' | 'invoice'; afterVersion?: number } | null>(null);
  const today = useTodayIso();
  const { confirm, element } = useConfirm();
  const { id, version, periods, contact, prices, readOnly } = lease;
  const booking = useBooking(id);
  const closure = useSetClosure();
  const save = useSaveLease();
  const busy = save.isPending || closure.isPending;
  const closeEditor = () => setEditor(null);
  const outstanding = periods.filter((period) => !period.paidAt && (period.total !== null || leaseDueDate(period) <= today));
  const upcoming = periods.filter((period) => period.total === null && leaseDueDate(period) > today);
  const paid = periods.filter((period) => period.paidAt).reverse();
  const lastBilled = periods.filter((period) => period.total !== null).at(-1);
  const stays = periods.filter((period) => !period.opening);
  const fullMonths = stays.filter((period) => period.end === period.fullEnd).length;
  const extraDays = stays.reduce((sum, period) =>
    sum + (period.end === period.fullEnd ? 0 : diffDays(period.start, period.end)), 0);
  const duration = [fullMonths && `${fullMonths} tháng`, extraDays && `${extraDays} ngày`].filter(Boolean).join(' ');
  const confirmed = outstanding.filter((period) => period.confirmedAt);
  const balance = confirmed.reduce((sum, period) => sum + leaseDue(period.total!, availableCredit(period)), 0);

  async function cancelLease() {
    const reason = await confirm({
      title: 'Hủy hợp đồng thuê tháng?',
      description: 'Phòng sẽ được mở lại. Ảnh giấy tờ của khách sẽ bị xóa vĩnh viễn. Chủ có thể khôi phục hợp đồng trong Booking đã xóa và tải lại ảnh.',
      confirmText: 'Hủy hợp đồng', destructive: true, reason: true,
    });
    if (reason === null) return;
    save.mutate({ id, body: { action: 'cancel', version, reason } }, { onSuccess: onClose });
  }

  async function confirmAction(period: LeasePeriod, action: 'confirm' | 'undoPayment') {
    const undo = action === 'undoPayment';
    const amount = period.collection?.received ?? leaseDue(period.total!, availableCredit(period));
    const summary = `${period.invoice?.number} · ${formatBillingPeriod(period.start, period.end)} · ${formatVND(amount)}`;
    const creditWarning = period.collection?.forwarded
      ? ' Tiền dư sẽ được rút khỏi kỳ sau. Nếu đã lập hóa đơn kỳ sau, cần gửi lại cho khách xác nhận.' : '';
    const result = await confirm({
      title: undo ? 'Chuyển kỳ này về chưa thu?' : 'Khách đã đồng ý với hóa đơn này?',
      description: undo
        ? `${summary}. Khoản thu sẽ được gỡ khỏi đối soát.${creditWarning} Nếu đã nhận tiền, hãy ghi nhận lại sau khi sửa. Đối soát sẽ tính theo ngày ghi nhận mới.`
        : summary,
      confirmText: undo ? 'Chuyển về chưa thu' : 'Chốt hóa đơn', destructive: undo,
    });
    if (result === null) return;
    save.mutate({ id, body: { action, version, start: period.start, opening: period.opening } }, {
      onSuccess: () => toast.success(undo ? 'Đã chuyển về chưa thu' : 'Đã ghi nhận khách xác nhận'),
    });
  }

  if (!readOnly && editor === 'edit') return <LeaseEditor lease={lease} onClose={closeEditor} />;
  if (!readOnly && editor === 'advance') return <AdvanceEditor lease={lease} onClose={closeEditor} />;
  if (!readOnly && editor === 'extend') return <TermEditor lease={lease} onClose={closeEditor} />;
  if (!readOnly && editor === 'shorten') return <EarlyCheckoutEditor lease={lease} onClose={closeEditor}
    onBill={(start) => setEditor({ start, mode: 'bill', afterVersion: version })} />;
  if (editor && typeof editor !== 'string') {
    if (editor.afterVersion !== undefined && version <= editor.afterVersion) {
      return <AppDialog open title="Đang tải hóa đơn mới" onClose={closeEditor}><LoadingBlock /></AppDialog>;
    }
    const period = periods.find((item) => item.start === editor.start && !!item.opening === !!editor.opening);
    if (period) {
      const props = { lease, period, onClose: closeEditor };
      if (editor.mode === 'invoice' && period.invoice) return <InvoiceDialog {...props} />;
      if (!readOnly && editor.mode === 'payment') return <PaymentDialog {...props} />;
      if (!readOnly && editor.mode === 'prices') return <PeriodEditor {...props} />;
      if (!readOnly && editor.mode === 'bill') {
        return <BillEditor {...props} onSaved={() => setEditor({ start: period.start, opening: period.opening, mode: 'invoice', afterVersion: version })} />;
      }
    }
  }

  function periodRow(period: LeasePeriod) {
    const { start, end, total, startMeter, endMeter, paidAt, sentAt, confirmedAt, credit, collection, opening } = period;
    const due = (total ?? 0) - availableCredit(period);
    const refund = period.rentPeriod === null && due < 0;
    return (
      <li className="space-y-2 py-3 text-sm" key={start + (opening ? '-opening' : '')}>
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="font-medium tabular-nums">{opening ? 'Nhận phòng' : period.rentPeriod === null ? 'Trả phòng' : 'Chốt kỳ'} · {formatDate(leaseDueDate(period))}</span>
          {paidAt ? <Pill tone="green">{refund ? 'Đã hoàn' : 'Đã thu'}</Pill> : confirmedAt ? <Pill tone="amber">{refund ? 'Chờ hoàn tiền' : due > 0 ? 'Đã chốt, chưa thu' : 'Chờ tất toán'}</Pill>
            : sentAt ? <Pill tone="blue">Chờ khách xác nhận</Pill> : total !== null ? <Pill tone="amber">Chưa gửi</Pill>
            : leaseDueDate(period) <= today ? <Pill tone="red">Cần lập hóa đơn</Pill> : <Pill>Chưa đến hạn</Pill>}
        </div>
        <BillingRanges period={period} />
        {credit > 0 && <p className="text-xs text-primary">Dư kỳ trước {formatVND(credit)}</p>}
        {total !== null ? (
          <details>
            <summary className="cursor-pointer py-1 text-primary">
              <span className="font-semibold">
                {collection && collection.received < 0 ? `Hoàn khách ${formatVND(-collection.received)}`
                  : refund ? `Cần hoàn ${formatVND(-due)}` : `${paidAt ? 'Thực thu ' : ''}${formatVND(collection?.received ?? Math.max(0, due))}`}
              </span> · Xem chi tiết
              {!opening && <span className="mt-1 block text-xs text-muted-foreground">
                Điện {formatNumber(startMeter!)} → {formatNumber(endMeter!)} kWh
              </span>}
            </summary>
            <div className="my-2 text-xs text-muted-foreground">
              <div>{period.invoice?.number}</div>
              {sentAt && <div>Đã gửi · {languageNames[period.invoiceLanguage!]} · {formatDateTime(sentAt)}</div>}
              {confirmedAt && <div>Khách xác nhận · {formatDateTime(confirmedAt)}</div>}
              {paidAt && <div className="break-words">
                Thu lúc {formatDateTime(paidAt)}
                {period.collectedBy && ` · ${period.collectedBy}`}
                {paymentEntries(period).map((line, index) => (
                  <div className="mt-1 wrap-anywhere" key={index}>
                    {line.refund ? `Hoàn · ${PAYMENT_LABELS[line.method!]}` : line.label ?? (line.method ? PAYMENT_LABELS[line.method] : 'Chưa có phương thức')}
                    {' · '}{formatVND(line.amount)} {line.reference}
                    {line.account && <p>{line.account.bank} · {line.account.number} · {line.account.beneficiary}</p>}
                  </div>
                ))}
                {!!collection?.forwarded && <div>Chuyển kỳ sau {formatVND(collection.forwarded)}</div>}
                {!!collection?.retained && <div>Chênh lệch {formatVND(collection.retained)}</div>}
              </div>}
            </div>
            <ChargeLines prices={period.prices} people={period.people} startMeter={startMeter!} endMeter={endMeter!} period={period} />
          </details>
        ) : (
          <p className="text-muted-foreground">
            {period.rentPeriod && `Phòng ${formatVND(period.prices.rent)} · `}
            {opening ? `Cọc ${formatVND(period.depositCharge ?? 0)}` : startMeter === null ? 'Chờ chỉ số kỳ trước' : `Điện đầu kỳ ${formatNumber(startMeter)} kWh`}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {period.invoice && (
            <Button variant={paidAt || sentAt ? 'outline' : 'default'} size="lg" onClick={() => setEditor({ start, opening, mode: 'invoice' })}>
              <FileText /> Xuất hóa đơn
            </Button>
          )}
          {!readOnly && paidAt && (
            <Button size="lg" variant="ghost" disabled={busy} onClick={() => confirmAction(period, 'undoPayment')}>
              Hoàn tác đã thu
            </Button>
          )}
          {!readOnly && !paidAt && <>
            {sentAt && !confirmedAt && (
              <ActionButton size="lg" loading={save.isPending} onClick={() => confirmAction(period, 'confirm')}>
                <Check /> Khách đã xác nhận
              </ActionButton>
            )}
            {confirmedAt && <Button size="lg" onClick={() => setEditor({ start, opening, mode: 'payment' })}>
              {refund ? 'Hoàn tiền' : due > 0 ? 'Thu tiền' : 'Tất toán'}
            </Button>}
            {(opening || leaseDueDate(period) <= today) && startMeter !== null && (
              <Button variant={total === null ? 'default' : 'outline'} size="lg" onClick={() => setEditor({ start, opening, mode: 'bill' })}>
                {opening ? <FileText /> : <Zap />} {total !== null ? 'Sửa hóa đơn' : opening ? 'Lập hóa đơn nhận phòng' : 'Nhập số điện'}
              </Button>
            )}
            {total === null && (
              <Button variant="outline" size="lg" onClick={() => setEditor({ start, opening, mode: 'prices' })}>Đặt giá kỳ này</Button>
            )}
          </>}
        </div>
      </li>
    );
  }

  return (
    <AppDialog open title={`${lease.propertyName} · Phòng ${lease.roomName}`}
      description={`${formatBillingPeriod(lease.checkIn, lease.checkOut)} · ${duration}${readOnly ? ' · Chỉ xem' : ''}`}
      onClose={onClose} busy={busy} size="lg"
      footer={<>
        {save.error && <ErrorBlock error={save.error} />}
        <Button disabled={busy} variant="outline" onClick={onClose}>Đóng</Button>
        {lease.canExtend && <Button disabled={busy} onClick={() => setEditor('extend')}><CalendarPlus /> Gia hạn</Button>}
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
        {lease.advanceFrom ? <div className="rounded-lg bg-muted p-3 text-sm">
          Thu phòng trước từ {formatDate(lease.advanceFrom)} · <b>Cọc đang giữ {formatVND(lease.depositHeld)}</b>
        </div> : !readOnly && stays.some((item) => item.total === null) && (
          <Button variant="outline" className="h-auto min-h-11 whitespace-normal" onClick={() => setEditor('advance')}>Ghi nhận cọc và tiền phòng đã thu bên ngoài</Button>
        )}
        {lease.residents?.map((person, index) => (
          <div key={index} className="rounded-lg bg-muted/60 p-3 text-sm wrap-anywhere">
            <b>{person.name}</b>
            {person.type === 'foreign' && <p>Visa {person.visaNumber || '—'} · Hạn {person.visaExpiry ? formatDate(person.visaExpiry) : '—'}</p>}
            <p>{person.type === 'foreign' ? 'Lưu trú' : 'Tạm trú'} · {person.registeredOn ? formatDate(person.registeredOn) : '—'}
              {' → '}{person.registeredUntil ? formatDate(person.registeredUntil) : 'Chưa nhập hạn'}</p>
            <ResidentDocuments person={person} />
          </div>
        ))}
        {booking.data && booking.data.closures.length > 0 && (
          <ClosureChecklist booking={booking.data} disabled={readOnly || busy} setClosure={closure} />
        )}
        {outstanding.length > 0 && (
          <section className="rounded-xl border border-amber-300 px-3 pt-3">
            <h3 className="text-sm font-semibold">Cần thanh toán · {outstanding.length} kỳ</h3>
            {confirmed.length > 0 && (
              <div className="text-sm text-amber-800">{balance ? `Đã chốt, chưa thu ${formatVND(balance)}` : 'Cần tất toán kỳ đã đủ tiền'}</div>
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
            <h3 className="text-sm font-semibold">Đã thu · {formatVND(paid.reduce((sum, period) => sum + (period.collection?.received ?? period.total!), 0))}</h3>
            {!readOnly && (
              <p className="mt-1 text-xs text-muted-foreground">
                Để sửa số điện, hoàn tác khoản thu của kỳ cần sửa và kỳ liền sau nếu kỳ đó cũng đã thu.
              </p>
            )}
            <ul className="divide-y">{paid.map(periodRow)}</ul>
          </section>
        )}
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            {stays.some((item) => item.total === null && diffDays(item.start, lease.checkOut) > 1) &&
              <Button variant="outline" onClick={() => setEditor('shorten')}>Trả phòng sớm</Button>}
            {!lastBilled && <Button variant="destructive" onClick={cancelLease}>Hủy hợp đồng</Button>}
          </div>
        )}
      </div>
    </AppDialog>
  );
}
