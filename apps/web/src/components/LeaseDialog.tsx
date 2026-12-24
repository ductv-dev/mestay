import { diffDays, installmentTotal, leaseDueDate, paymentHistory, paymentTone, remainingBalance, paymentEntries, PAYMENT_LABELS, type LeaseDetail, type LeasePeriod } from '@mestay/shared';
import { CalendarPlus, Check, ClipboardList, Contact, FileText, MessageSquareText, Pencil, Trash2, Zap } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ActionButton } from '@/components/common/action-button';
import { AppDialog } from '@/components/common/app-dialog';
import { ClosureChecklist } from '@/components/common/closure-checklist';
import { useConfirm } from '@/components/common/confirm';
import { ErrorBlock, InfoList, LoadingBlock, Pill } from '@/components/common/page';
import { Button } from '@/components/ui/button';
import { formatBillingPeriod, formatDate, formatDateTime, formatNumber, formatVND } from '@/lib/format';
import { checkedOutEarly, checkoutChoices } from '@/lib/lease-checkout';
import { languageNames } from '@/lib/lease-invoice';
import { useBooking, useLease, useSaveLease, useSetClosure } from '@/lib/queries';
import { useTodayIso } from '@/lib/sync';
import { AdvanceEditor, BillEditor, BillingRanges, ChargeLines, EarlyCheckoutEditor, LeaseEditor, LeaseResidentsEditor, PeriodEditor, TermEditor } from './LeaseForms';
import { InvoiceDialog } from './LeaseInvoice';
import { feeRateText, waterRateText } from './LeasePriceFields';
import { OwnerMessageDialog } from './OwnerMessageDialog';
import { PaymentDialog } from './PaymentDialog';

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
  const [editor, setEditor] = useState<'edit' | 'profile' | 'registration' | 'extend' | 'shorten' | 'advance' |
    { start: string; opening?: boolean; mode: 'prices' | 'bill' | 'payment' | 'invoice' | 'message'; afterVersion?: number } | null>(null);
  const [receipt, setReceipt] = useState<{ start: string; opening?: boolean; version: number; notice: string }>();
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
  const collected = periods.reduce((sum, period) =>
    sum + (period.paidAt ? period.collection?.received ?? period.total! : installmentTotal(period)), 0);
  const paid = periods.filter((period) => period.paidAt).reverse();
  const lastBilled = periods.filter((period) => period.total !== null).at(-1);
  const stays = periods.filter((period) => !period.opening);
  const fullMonths = stays.filter((period) => period.end === period.fullEnd).length;
  const extraDays = stays.reduce((sum, period) =>
    sum + (period.end === period.fullEnd ? 0 : diffDays(period.start, period.end)), 0);
  const duration = [fullMonths && `${fullMonths} tháng`, extraDays && `${extraDays} ngày`].filter(Boolean).join(' ');
  const confirmed = outstanding.filter((period) => period.confirmedAt);
  const balance = confirmed.reduce((sum, period) => sum + Math.max(0, remainingBalance(period)), 0);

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
    const last = paymentHistory(period).at(-1);
    const amount = last?.collection?.received ?? Math.max(0, remainingBalance(period));
    const summary = `${period.invoice?.number} · ${formatBillingPeriod(period.start, period.end)} · ${formatVND(amount)}`;
    const creditWarning = period.collection?.forwarded
      ? ' Tiền dư sẽ được rút khỏi kỳ sau. Nếu đã lập hóa đơn kỳ sau, cần gửi lại cho khách xác nhận.' : '';
    const result = await confirm({
      title: undo ? 'Hoàn tác lần thanh toán cuối?' : 'Khách đã đồng ý với hóa đơn này?',
      description: undo
        ? `${summary}${last ? ' · ' + formatDateTime(last.paidAt) : ''}. Chỉ lần thanh toán cuối sẽ được gỡ khỏi đối soát.${creditWarning} Nếu đã nhận tiền, hãy ghi nhận lại đúng thời điểm thực thu sau khi sửa.`
        : summary,
      confirmText: undo ? 'Hoàn tác lần cuối' : 'Chốt hóa đơn', destructive: undo,
    });
    if (result === null) return;
    save.mutate({ id, body: { action, version, start: period.start, opening: period.opening } }, {
      onSuccess: () => toast.success(undo ? 'Đã hoàn tác lần thanh toán cuối' : 'Đã ghi nhận khách xác nhận'),
    });
  }

  async function removeInvoice(period: LeasePeriod) {
    const advance = installmentTotal(period);
    const result = await confirm({
      title: 'Xóa hóa đơn này?',
      description: `${period.invoice?.number} · ${formatBillingPeriod(period.start, period.end)} · ${formatVND(period.total!)}. `
        + 'Kỳ sẽ quay về chưa lập hóa đơn: bỏ chỉ số điện cuối kỳ, tổng tiền và mã hóa đơn.'
        + (period.sentAt ? ' Hóa đơn đã gửi khách sẽ không còn hiệu lực, hãy báo khách bỏ qua.' : '')
        + (advance ? ` Giữ ${formatVND(advance)} khách đã trả trước.` : '')
        + ' Nhật ký vẫn lưu bản cũ.',
      confirmText: 'Xóa hóa đơn', destructive: true,
    });
    if (result === null) return;
    save.mutate({ id, body: { action: 'unbill', version, start: period.start } }, {
      onSuccess: () => toast.success('Đã xóa hóa đơn. Kỳ quay về chưa lập hóa đơn.'),
    });
  }

  if (!readOnly && (editor === 'profile' || editor === 'registration')) {
    return <LeaseResidentsEditor lease={lease} section={editor} onClose={closeEditor} />;
  }
  if (!readOnly && editor === 'edit') return <LeaseEditor lease={lease} onClose={closeEditor} />;
  if (!readOnly && editor === 'advance') return <AdvanceEditor lease={lease} onClose={closeEditor} />;
  if (!readOnly && editor === 'extend') return <TermEditor lease={lease} onClose={closeEditor}
    onInvoice={(start, afterVersion) => setEditor({ start, mode: 'invoice', afterVersion })} />;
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
      if (editor.mode === 'message' && (period.paidAt || period.installments?.length)) return <OwnerMessageDialog {...props} />;
      if (!readOnly && editor.mode === 'payment') return <PaymentDialog {...props} onSaved={(notice, previousVersion) => {
        setReceipt({ start: period.start, opening: period.opening, version: previousVersion + 1, notice });
        closeEditor();
      }} />;
      if (!readOnly && editor.mode === 'prices') return <PeriodEditor {...props} />;
      if (!readOnly && editor.mode === 'bill') {
        return <BillEditor {...props} onSaved={() => setEditor({ start: period.start, opening: period.opening, mode: 'invoice', afterVersion: version })} />;
      }
    }
  }

  function messageButton({ start, opening }: Pick<LeasePeriod, 'start' | 'opening'>) {
    return (
      <Button size="lg" variant="outline" disabled={busy} onClick={() => setEditor({ start, opening, mode: 'message' })}>
        <MessageSquareText /> Tin nhắn gửi chủ
      </Button>
    );
  }

  function periodRow(period: LeasePeriod) {
    const { start, end, total, startMeter, endMeter, paidAt, sentAt, confirmedAt, credit, collection, opening } = period;
    const due = remainingBalance(period);
    const received = installmentTotal(period);
    const history = paymentHistory(period);
    const tone = paymentTone(leaseDueDate(period), today);
    const hasPartial = period.installments?.some((item) => !item.advance);
    const refund = period.rentPeriod === null && due < 0;
    return (
      <li className="space-y-2 py-3 text-sm" key={start + (opening ? '-opening' : '')}>
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="font-medium tabular-nums">{opening ? 'Nhận phòng' : period.rentPeriod === null ? 'Trả phòng' : 'Chốt kỳ'} · {formatDate(leaseDueDate(period))}</span>
          {paidAt ? <Pill tone="green">{refund ? 'Đã hoàn' : 'Đã thu'}</Pill> : confirmedAt ? <Pill tone={due > 0 ? tone : 'blue'}>{refund ? 'Chờ hoàn tiền' : due > 0 ? received ? 'Đã thu một phần' : 'Đã chốt, chưa thu' : 'Chờ tất toán'}</Pill>
            : sentAt ? <Pill tone={due > 0 ? tone : 'blue'}>Chờ khách xác nhận</Pill> : total !== null ? <Pill tone={due > 0 ? tone : 'blue'}>Chưa gửi</Pill>
            : leaseDueDate(period) <= today ? <Pill tone={tone}>Cần lập hóa đơn</Pill> : <Pill>Chưa đến hạn</Pill>}
        </div>
        <BillingRanges period={period} />
        {!paidAt && tone !== 'blue' && (total === null || due > 0) &&
          <Pill tone={tone}>{leaseDueDate(period) === today ? 'Đến hạn hôm nay' : `Quá hạn ${diffDays(leaseDueDate(period), today)} ngày`}</Pill>}
        {!paidAt && !!received && <p className="font-semibold text-primary">
          Đã nhận {formatVND(received)} · {due < 0 ? 'Dư' : total === null ? 'Còn tiền phòng' : 'Còn thu'} {formatVND(Math.abs(due))}
        </p>}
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
                {period.endWater != null && ` · Nước ${formatNumber(period.startWater ?? 0)} → ${formatNumber(period.endWater)} m³`}
              </span>}
            </summary>
            <div className="my-2 text-xs text-muted-foreground">
              <div>{period.invoice?.number}</div>
              {sentAt && <div>Đã gửi · {languageNames[period.invoiceLanguage!]} · {formatDateTime(sentAt)}</div>}
              {confirmedAt && <div>Khách xác nhận · {formatDateTime(confirmedAt)}</div>}
            </div>
            <ChargeLines prices={period.prices} people={period.people} startMeter={startMeter!} endMeter={endMeter!} period={period} />
          </details>
        ) : (
          <p className="text-muted-foreground">
            {period.rentPeriod && `Phòng ${formatVND(period.prices.rent)} · `}
            {opening ? `Cọc ${formatVND(period.depositCharge ?? 0)}` : startMeter === null ? 'Chờ chỉ số kỳ trước' : `Điện đầu kỳ ${formatNumber(startMeter)} kWh`}
            {!opening && startMeter !== null && period.prices.waterMetered && period.startWater != null
              && ` · Nước đầu kỳ ${formatNumber(period.startWater)} m³`}
          </p>
        )}
        {!!history.length && <details className="rounded-md bg-muted px-3 py-2">
          <summary className="cursor-pointer font-medium">Lịch sử thanh toán ({history.length}) · {formatDateTime(history.at(-1)!.paidAt)}</summary>
          {history.map((item, index) => <div className="mt-2 border-t pt-2 text-xs" key={index}>
                <b>{item.stage === 'advance' ? 'Trả trước' : item.stage === 'partial' ? 'Thu một phần' : 'Tất toán'} · {formatDateTime(item.paidAt)}</b>
                {item.collectedBy && ` · ${item.collectedBy}`}
                {paymentEntries(item).map((line, index) => (
                  <div className="mt-1 wrap-anywhere" key={index}>
                    {line.refund ? `Hoàn · ${PAYMENT_LABELS[line.method!]}` : line.label ?? (line.method ? PAYMENT_LABELS[line.method] : 'Chưa có phương thức')}
                    {' · '}{formatVND(line.amount)} {line.reference}
                    {line.account && <p>{line.account.bank} · {line.account.number} · {line.account.beneficiary}</p>}
                  </div>
                ))}
                {!!item.collection?.forwarded && <div>Chuyển kỳ sau {formatVND(item.collection.forwarded)}</div>}
                {!!item.collection?.retained && <div>Chênh lệch {formatVND(item.collection.retained)}</div>}
                {item.stage === 'final' && !!item.collection?.waived && <div>Bỏ qua tiền lẻ {formatVND(item.collection.waived)}</div>}
          </div>)}
        </details>}
        <div className="flex flex-wrap gap-2">
          {period.invoice && (
            <Button variant={paidAt || sentAt ? 'outline' : 'default'} size="lg" onClick={() => setEditor({ start, opening, mode: 'invoice' })}>
              <FileText /> Xuất hóa đơn
            </Button>
          )}
          {history.length > 0 && messageButton(period)}
          {!readOnly && history.length > 0 && (
            <Button size="lg" variant="ghost" disabled={busy} onClick={() => confirmAction(period, 'undoPayment')}>
              Hoàn tác lần cuối
            </Button>
          )}
          {!readOnly && !paidAt && <>
            {sentAt && !confirmedAt && (
              <ActionButton size="lg" loading={save.isPending} onClick={() => confirmAction(period, 'confirm')}>
                <Check /> Khách đã xác nhận
              </ActionButton>
            )}
            {confirmedAt && <Button size="lg" onClick={() => setEditor({ start, opening, mode: 'payment' })}>
              {refund ? 'Hoàn tiền' : due > 0 ? received ? 'Thu nốt' : 'Thu tiền' : 'Tất toán'}
            </Button>}
            {!opening && period.rentPeriod && total === null && leaseDueDate(period) > today && due > 0 &&
              <Button size="lg" onClick={() => setEditor({ start, opening, mode: 'payment' })}>Thu trước tiền phòng</Button>}
            {!hasPartial && (opening || leaseDueDate(period) <= today) && startMeter !== null && (
              <Button variant={total === null ? 'default' : 'outline'} size="lg" onClick={() => setEditor({ start, opening, mode: 'bill' })}>
                {opening ? <FileText /> : <Zap />} {total !== null ? 'Sửa hóa đơn' : opening ? 'Lập hóa đơn nhận phòng' : 'Nhập số điện'}
              </Button>
            )}
            {total === null && (
              <Button variant="outline" size="lg" onClick={() => setEditor({ start, opening, mode: 'prices' })}>Đặt giá kỳ này</Button>
            )}
            {/* Chỉ kỳ đã lập gần nhất, chưa thu sau khi lập. Hóa đơn nhận phòng dùng Sửa hóa đơn. */}
            {!opening && period === lastBilled && !hasPartial && (
              <Button variant="ghost" size="lg" className="text-destructive" disabled={busy} onClick={() => removeInvoice(period)}>
                <Trash2 /> Xóa hóa đơn
              </Button>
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
        {receipt?.version === version && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
            <span>{receipt.notice}</span>
            {messageButton(receipt)}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Thuê tháng · {contact.people} người</h3>
          {!readOnly && <Button variant="outline" onClick={() => setEditor('edit')}><Pencil /> Sửa hợp đồng</Button>}
        </div>
        {!readOnly && <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="lg" className="flex-1" onClick={() => setEditor('profile')}>
            <Contact /> Thông tin khách
          </Button>
          <Button variant="outline" size="lg" className="flex-1" onClick={() => setEditor('registration')}>
            <ClipboardList /> Đăng ký lưu trú
          </Button>
        </div>}
        {lease.advanceFrom ? <div className="rounded-lg bg-muted p-3 text-sm">
          Thu phòng trước từ {formatDate(lease.advanceFrom)} · Thực thu {formatVND(collected)} · <b>Cọc đang giữ {formatVND(lease.depositHeld)}</b>
        </div> : !readOnly && stays.some((item) => item.total === null) && (
          <Button variant="outline" className="h-auto min-h-11 whitespace-normal" onClick={() => setEditor('advance')}>Ghi nhận cọc và tiền phòng đã thu bên ngoài</Button>
        )}
        {booking.data && booking.data.closures.length > 0 && (
          <ClosureChecklist booking={booking.data} disabled={readOnly || busy} setClosure={closure} />
        )}
        {outstanding.length > 0 && (
          <section className="rounded-xl border border-amber-300 px-3 pt-3">
            <h3 className="text-sm font-semibold">Cần thanh toán · {outstanding.length} kỳ</h3>
            {confirmed.length > 0 && (
              <div className="text-sm text-amber-800">{balance ? `Còn thu ${formatVND(balance)}` : 'Cần tất toán kỳ đã đủ tiền'}</div>
            )}
            <ul className="divide-y">{outstanding.map(periodRow)}</ul>
          </section>
        )}
        <details className="rounded-xl border">
          <summary className="cursor-pointer p-3 text-sm font-medium">{readOnly ? 'Người ở và đơn giá' : 'Đơn giá và ghi chú'} · {formatVND(prices.rent)}/tháng</summary>
          <InfoList items={[
            ['Người thuê', readOnly ? contact.guestName : null],
            ['Điện thoại', readOnly ? contact.guestPhone : null],
            ['WhatsApp', readOnly ? contact.whatsapp : null], ['Điện ban đầu', `${formatNumber(lease.initialMeter)} kWh`],
            ['Nước ban đầu', prices.waterMetered ? `${formatNumber(lease.initialWater ?? 0)} m³` : null],
            ['Giá điện', `${formatVND(prices.electricityRate)}/kWh`],
            ['Nước', waterRateText(prices)],
            ['Dịch vụ', formatVND(prices.serviceFee)],
            ...(prices.otherFees ?? []).map((fee): [string, string] => [fee.name, feeRateText(fee)]),
            ['Giảm giá', formatVND(prices.discount)],
            ...(readOnly ? contact.occupants : []).map((person, index): [string, string] => [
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
            <h3 className="text-sm font-semibold">Đã tất toán · {paid.length} hóa đơn</h3>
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
            {checkoutChoices(lease).length > 0 && <Button variant="outline" onClick={() => setEditor('shorten')}>
              {checkedOutEarly(lease) ? 'Đổi ngày trả' : 'Trả phòng sớm'}
            </Button>}
            {!lastBilled && !periods.some((item) => item.installments?.length) && <Button variant="destructive" onClick={cancelLease}>Hủy hợp đồng</Button>}
          </div>
        )}
      </div>
    </AppDialog>
  );
}
