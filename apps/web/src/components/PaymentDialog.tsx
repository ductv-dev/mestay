import {
  availableCredit, collectionAmounts, EARLIER_RECEIPTS_ERROR, installmentTotal, leaseChangeSchema, leasePaymentTimeSchema, remainingBalance, MAX_RETAINED,
  PAYMENT_LABELS, PAYMENT_METHODS,
  type LeaseDetail, type LeasePeriod, type LeaseRefund, type SurplusAction,
} from '@mestay/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ActionButton } from '@/components/common/action-button';
import { AppDialog } from '@/components/common/app-dialog';
import { FormError, FormField, MoneyInput, moneyText, moneyValue } from '@/components/common/form';
import { ErrorBlock } from '@/components/common/page';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { formatBillingPeriod, formatDateTime, formatVND } from '@/lib/format';
import { usePaymentOptions, useSaveLease } from '@/lib/queries';

const emptyLine = (amount: number) => ({ choice: '', amount, reference: '', time: '' });

/** datetime-local không có múi giờ. Luôn đọc giờ Việt Nam, kể cả khi thiết bị dùng múi giờ khác. */
function paymentIso(time: string) {
  if (!time) return undefined;
  const date = new Date(time + '+07:00');
  return Number.isFinite(date.getTime()) ? date.toISOString() : '';
}

/** Giá trị datetime-local theo giờ Việt Nam, dùng làm giới hạn khi chọn giờ. */
function vnInput(iso: string) {
  return new Date(Date.parse(iso) + 7 * 3_600_000).toISOString().slice(0, 16);
}

/** Cùng quy tắc với máy chủ: không ở tương lai, không sớm hơn lần thu gần nhất. */
function timeError(iso: string | undefined, now: string, previous?: string) {
  if (iso === undefined) return undefined;
  const parsed = leasePaymentTimeSchema.safeParse(iso);
  if (!parsed.success) return parsed.error.issues[0]?.message;
  if (iso > now) return 'Thời điểm thanh toán không được ở tương lai';
  if (previous && Date.parse(iso) < Date.parse(previous)) return `Không được sớm hơn lần thu gần nhất (${formatDateTime(previous)})`;
  return undefined;
}

export function PaymentDialog({ lease, period, onClose, onSaved }: {
  lease: LeaseDetail; period: LeasePeriod; onClose: () => void;
  onSaved: (notice: string, previousVersion: number) => void;
}) {
  const [base] = useState(() => {
    // Hóa đơn nhận phòng trùng ngày đầu với kỳ đầu: tìm theo cả start và opening, kỳ sau là phần tử kế tiếp.
    const index = lease.periods.findIndex((item) => item.start === period.start && !!item.opening === !!period.opening);
    return { version: lease.version, period, next: lease.periods[index + 1] };
  });
  const { total, credit, invoice, start, end, opening, depositUsed = 0 } = base.period;
  const advance = total === null;
  const dates = advance && base.period.rentPeriod ? base.period.rentPeriod : { start, end };
  const prior = installmentTotal(base.period);
  const available = availableCredit(base.period) + prior;
  const due = Math.max(0, remainingBalance(base.period));
  const [settlementTime, setSettlementTime] = useState('');
  const previousTime = base.period.installments?.at(-1)?.paidAt;
  const now = new Date().toISOString();
  // Quyết toán trả phòng: cọc và tiền dư lớn hơn chi phí thì hoàn phần chênh cho khách.
  const refundDue = !advance && base.period.rentPeriod === null && !opening && available > total!;
  const [refund, setRefund] = useState<LeaseRefund>({ method: 'cash', reference: '' });
  const [lines, setLines] = useState(() => due ? [emptyLine(due)] : []);
  const [action, setAction] = useState<SurplusAction>();
  const [acceptShortfall, setAcceptShortfall] = useState(true);
  const options = usePaymentOptions(lease.propertyId);
  const save = useSaveLease();
  const stale = base.version !== lease.version;
  const active = options.data ?? [];
  const rounding = { prior, depositCharge: base.period.depositCharge, acceptShortfall: !advance && acceptShortfall };
  const amounts = collectionAmounts(total ?? due + available, available, lines, refundDue ? 'return' : action, rounding);
  const { difference, waived } = amounts;
  const canCloseWithoutPayment = !advance && prior > 0 && lines.length === 1
    && collectionAmounts(total!, available, [], undefined, rounding).canWaive;
  const surplus = refundDue ? 'return' : action ?? (difference > 0 && difference <= MAX_RETAINED ? 'accept' : undefined);
  const partial = advance || (difference < 0 && !waived);
  const canForward = !!base.next && !base.next.paidAt && !base.next.installments?.length;
  const times = lines.map((line) => paymentIso(line.time));
  const timeErrors = times.map((iso) => timeError(iso, now, previousTime));
  const settlementError = lines.length ? undefined : timeError(paymentIso(settlementTime), now, previousTime);
  // Giao dịch muộn nhất là lần tất toán. Dòng chưa nhập giờ tính là lúc ghi nhận, xếp như máy chủ.
  const ordered = lines.map((line, index) => ({ amount: line.amount, at: times[index] || now }))
    .sort((a, b) => a.at.localeCompare(b.at));
  const earlier = ordered.slice(0, -1).reduce((sum, item) => sum + item.amount, 0);
  const earlierCovers = !partial && !!earlier && earlier + available >= total!;
  const parsed = leaseChangeSchema.safeParse({
    ...(partial ? { action: 'installment' } : {
      action: 'payment', surplus, acceptShortfall: waived ? true : undefined,
      refund: refundDue ? { method: refund.method, reference: refund.reference?.trim() || undefined } : undefined,
    }),
    start, opening, version: base.version, paidAt: lines.length ? undefined : paymentIso(settlementTime),
    lines: lines.map(({ choice, amount, reference, time }) => {
      const option = active.find((item) => item.id === choice);
      return { method: option?.method ?? choice, optionId: option?.id, amount, reference, paidAt: paymentIso(time) };
    }),
  });
  const blocked = stale || !parsed.success || (partial ? difference > 0 : !!amounts.error) || (surplus === 'carry' && !canForward)
    || timeErrors.some(Boolean) || !!settlementError || earlierCovers;
  function update(index: number, fields: Partial<ReturnType<typeof emptyLine>>) {
    setLines((previous) => previous.map((line, position) => position === index ? { ...line, ...fields } : line));
    if (fields.amount !== undefined) setAction(undefined);
  }

  return (
    <AppDialog open title={advance ? 'Thu trước tiền phòng' : refundDue ? 'Hoàn tiền cho khách' : 'Ghi nhận thanh toán'} busy={save.isPending} onClose={onClose}
      description={`${invoice?.guestName ?? lease.contact.guestName} · ${formatBillingPeriod(dates.start, dates.end)}`}
      footer={<>
        {save.error && <ErrorBlock error={save.error} />}
        <Button variant="outline" disabled={save.isPending} onClick={onClose}>Đóng</Button>
        <ActionButton type="submit" form="lease-payment" loading={save.isPending} disabled={blocked}>
          {waived ? `Bỏ qua ${formatVND(waived)} và tất toán`
            : advance ? 'Ghi nhận trả trước' : partial ? 'Xác nhận thu một phần' : refundDue ? 'Xác nhận đã hoàn' : due ? 'Xác nhận đã thu đủ' : 'Xác nhận tất toán'}
        </ActionButton>
      </>}>
      <form className="space-y-4" id="lease-payment" onSubmit={(event) => {
        event.preventDefault();
        if (blocked || !parsed.success || save.isPending) return;
        save.mutate({ id: lease.id, body: parsed.data }, { onSuccess: () => {
          onSaved(waived ? `Đã tất toán, bỏ qua ${formatVND(waived)} tiền lẻ` : refundDue ? 'Đã ghi nhận hoàn tiền cho khách'
            : surplus === 'carry' ? 'Đã ghi nhận và chuyển tiền dư sang kỳ sau' : 'Đã ghi nhận thanh toán', base.version);
        } });
      }}>
        <div className="space-y-1 rounded-xl bg-muted p-3 text-sm tabular-nums">
          {invoice && <p className="text-xs text-muted-foreground">{invoice.number}</p>}
          {advance && <p>Chỉ thu tiền phòng kỳ tới. Điện, nước và dịch vụ sẽ tính khi chốt kỳ.</p>}
          {advance && !!credit && <p>Dư kỳ trước {formatVND(credit)}</p>}
          {!!prior && <p>Đã nhận {formatVND(prior)}{previousTime && ` · Lần cuối ${formatDateTime(previousTime)}`}</p>}
          {!!available && !advance && <p>
            Chi phí {formatVND(total!)}
            {!!depositUsed && ` · Trừ cọc ${formatVND(depositUsed)}`}
            {!!credit && ` · Dư kỳ trước ${formatVND(credit)}`}
          </p>}
          <p className="flex flex-wrap justify-between gap-1 font-semibold text-primary">
            {refundDue ? 'Hoàn cho khách' : 'Cần thu'} <span>{formatVND(refundDue ? amounts.returned : due)}</span>
          </p>
          {canCloseWithoutPayment && <Button type="button" variant="link" className="px-0" onClick={() => {
            setLines([]);
            setAction(undefined);
            setAcceptShortfall(true);
          }}>Bỏ qua tiền lẻ còn lại</Button>}
        </div>
        {!lines.length && (
          <FormField label={refundDue ? 'Thời điểm hoàn tiền (giờ Việt Nam)' : 'Thời điểm tất toán (giờ Việt Nam)'}
            hint="Để trống để dùng thời điểm ghi nhận." error={settlementError}>
            <Input type="datetime-local" max={vnInput(now)} min={previousTime && vnInput(previousTime)}
              value={settlementTime} onChange={(event) => setSettlementTime(event.target.value)} />
          </FormField>
        )}
        {refundDue && <div className="space-y-3 rounded-xl border p-3">
          <FormField label="Hoàn bằng">
            <NativeSelect className="w-full" value={refund.method}
              onChange={(event) => setRefund({ ...refund, method: event.target.value as LeaseRefund['method'] })}>
              <NativeSelectOption value="cash">{PAYMENT_LABELS.cash}</NativeSelectOption>
              <NativeSelectOption value="transfer">{PAYMENT_LABELS.transfer}</NativeSelectOption>
            </NativeSelect>
          </FormField>
          <FormField label={refund.method === 'transfer' ? 'Mã giao dịch chuyển khoản' : 'Ghi chú'}
            hint="Dùng để đối soát, chỉ hiển thị nội bộ.">
            <Input maxLength={160} value={refund.reference ?? ''} onChange={(event) => setRefund({ ...refund, reference: event.target.value })} />
          </FormField>
          <p className="text-sm text-muted-foreground">Chỉ xác nhận sau khi đã hoàn {formatVND(amounts.returned)} cho khách.</p>
        </div>}
        {options.error && !refundDue && <ErrorBlock error={options.error} />}
        {lines.map((line, index) => {
          const option = active.find((item) => item.id === line.choice);
          return (
            <div key={index} role="group" aria-label={`Khoản thu ${index + 1}`} className="min-w-0 space-y-3 rounded-xl border p-3">
              <div className="flex items-center justify-between">
                <b className="text-sm">Khoản thu {index + 1}</b>
                {lines.length > 1 && <Button variant="ghost" size="icon" type="button" aria-label={`Bỏ khoản thu ${index + 1}`}
                  onClick={() => { setLines(lines.filter((_, position) => position !== index)); setAction(undefined); }}><Trash2 /></Button>}
              </div>
              <FormField label="Phương thức thanh toán">
                <NativeSelect className="w-full" required value={line.choice}
                  onChange={(event) => update(index, { choice: event.target.value })}>
                  <NativeSelectOption value="">Chọn phương thức</NativeSelectOption>
                  {PAYMENT_METHODS.filter((key) => key !== 'transfer').map((key) =>
                    <NativeSelectOption key={key} value={key}>{PAYMENT_LABELS[key]}</NativeSelectOption>)}
                  {active.map((item) => <NativeSelectOption key={item.id} value={item.id}>
                    {PAYMENT_LABELS[item.method]} · {item.label}
                  </NativeSelectOption>)}
                </NativeSelect>
              </FormField>
              {option?.account && <p className="wrap-anywhere rounded-lg bg-muted p-2 text-sm">
                {option.account.bank} · <b>{option.account.number}</b><br />{option.account.beneficiary}
              </p>}
              <FormField label="Số tiền nhận" hint={due > 0 && lines.length === 1 ? 'Nhập số thực nhận nếu khách trả một phần.' : undefined}>
                <MoneyInput required value={moneyText(line.amount)}
                  onChange={(value) => update(index, { amount: moneyValue(value) ?? 0 })} />
              </FormField>
              <FormField label="Thời điểm thanh toán (giờ Việt Nam)" hint="Để trống nếu vừa nhận tiền." error={timeErrors[index]}>
                <Input type="datetime-local" max={vnInput(now)} min={previousTime && vnInput(previousTime)}
                  value={line.time} onChange={(event) => update(index, { time: event.target.value })} />
              </FormField>
              <FormField label="Mã giao dịch hoặc ghi chú">
                <Input maxLength={160} value={line.reference} onChange={(event) => update(index, { reference: event.target.value })} />
              </FormField>
            </div>
          );
        })}
        {!!due && <>
          {lines.length > 1 && <p className="text-sm text-primary">Mỗi khoản là một giao dịch riêng. Lịch sử sẽ sắp xếp theo thời điểm thanh toán.</p>}
          <p className="text-xs text-muted-foreground">Ghi chú dùng nội bộ. Không nhập số thẻ hoặc mã bảo mật.
            {!options.isLoading && !active.some((item) => item.account) && ' Để nhận chuyển khoản, chủ cần thêm tài khoản tại Phương thức thu.'}
          </p>
          {lines.length < 20 && <Button variant="outline" type="button" className="w-full" onClick={() => {
            setLines([...lines, emptyLine(Math.max(-difference, 0))]);
            setAction(undefined);
          }}><Plus /> Thêm khoản thu</Button>}
        </>}
        {!refundDue && <div className="space-y-2 rounded-xl bg-muted p-3 text-sm tabular-nums" aria-live="polite">
          <div className="flex justify-between gap-2">Khách đưa <b>{formatVND(amounts.tendered)}</b></div>
          {!advance && amounts.canWaive && lines.length > 0 && (
            <label className="flex min-h-11 items-center gap-2">
              <Checkbox checked={acceptShortfall} onCheckedChange={(checked) => setAcceptShortfall(checked === true)} />
              Bỏ qua {formatVND(-difference)} tiền lẻ, không thu thêm
            </label>
          )}
          {difference < 0 && !waived && <p className="font-semibold text-amber-900">Còn lại sau lần thu này {formatVND(-difference)}</p>}
          {advance && difference > 0 && <FormError message="Vượt tiền phòng còn lại của kỳ này" />}
          {!advance && difference > 0 && <>
            <FormField label={`Dư ${formatVND(difference)}`}>
              <NativeSelect className="w-full" value={surplus ?? ''} onChange={(event) => setAction(event.target.value as SurplusAction)}>
                <NativeSelectOption value="" disabled>Chọn cách xử lý tiền dư</NativeSelectOption>
                {difference <= MAX_RETAINED && <NativeSelectOption value="accept">Chấp nhận chênh lệch</NativeSelectOption>}
                <NativeSelectOption value="return">Trả lại bằng tiền mặt</NativeSelectOption>
                {canForward && <NativeSelectOption value="carry">Trừ vào kỳ sau</NativeSelectOption>}
              </NativeSelect>
            </FormField>
            {!canForward && <p>{base.next ? 'Kỳ sau đã thu tiền.' : 'Cần gia hạn để có kỳ tiếp theo.'}</p>}
            {surplus === 'carry' && base.next && <p>
              Trừ {formatVND(difference)} vào kỳ {formatBillingPeriod(base.next.start, base.next.end)}.
              {base.next.invoice && ' Hóa đơn kỳ sau sẽ được lập lại, cần gửi khách xác nhận lại.'}
            </p>}
            {surplus === 'return' && <p>Chỉ xác nhận sau khi đã trả khách {formatVND(difference)} tiền mặt.</p>}
          </>}
          {!partial && <div className="flex justify-between gap-2 font-semibold text-primary">Thực thu lần này <span>{formatVND(amounts.received)}</span></div>}
          {!partial && <FormError message={amounts.error ?? (earlierCovers ? EARLIER_RECEIPTS_ERROR : null)} />}
          {!parsed.success && !settlementError && !timeErrors.some(Boolean) && lines.every((line) => line.choice) &&
            <FormError message={parsed.error.issues[0]?.message} />}
        </div>}
        {stale && !save.isPending && <FormError message="Hợp đồng vừa thay đổi. Hãy đóng và kiểm tra lại." />}
      </form>
    </AppDialog>
  );
}
