import {
  collectionAmounts, leaseChangeSchema, leaseDue, MAX_RETAINED, PAYMENT_LABELS, PAYMENT_METHODS,
  type LeaseDetail, type LeasePeriod, type SurplusAction,
} from '@mestay/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ActionButton } from '@/components/common/action-button';
import { AppDialog } from '@/components/common/app-dialog';
import { FormError, FormField, MoneyInput, moneyText, moneyValue } from '@/components/common/form';
import { ErrorBlock } from '@/components/common/page';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { formatBillingPeriod, formatVND } from '@/lib/format';
import { usePaymentOptions, useSaveLease } from '@/lib/queries';

const emptyLine = (amount: number) => ({ choice: '', amount, reference: '' });

export function PaymentDialog({ lease, period, onClose }: {
  lease: LeaseDetail; period: LeasePeriod; onClose: () => void;
}) {
  const [base] = useState({ version: lease.version, period, next: lease.periods.find((item) => item.start === period.end) });
  const { total, credit, invoice, start, end } = base.period;
  const due = leaseDue(total!, credit);
  const [lines, setLines] = useState(() => due ? [emptyLine(due)] : []);
  const [action, setAction] = useState<SurplusAction>();
  const options = usePaymentOptions(lease.propertyId);
  const save = useSaveLease();
  const stale = base.version !== lease.version;
  const active = options.data ?? [];
  const amounts = collectionAmounts(total!, credit, lines, action);
  const { difference } = amounts;
  const surplus = action ?? (difference > 0 && difference <= MAX_RETAINED ? 'accept' : undefined);
  const canForward = !!base.next && !base.next.paidAt;
  const parsed = leaseChangeSchema.safeParse({
    action: 'payment', start, version: base.version, surplus,
    lines: lines.map(({ choice, amount, reference }) => {
      const option = active.find((item) => item.id === choice);
      return { method: option?.method ?? choice, optionId: option?.id, amount, reference };
    }),
  });
  const blocked = stale || !parsed.success || !!amounts.error || (surplus === 'carry' && !canForward);
  function update(index: number, fields: Partial<ReturnType<typeof emptyLine>>) {
    setLines((previous) => previous.map((line, position) => position === index ? { ...line, ...fields } : line));
    if (fields.amount !== undefined) setAction(undefined);
  }

  return (
    <AppDialog open title="Ghi nhận thanh toán" busy={save.isPending} onClose={onClose}
      description={`${invoice?.guestName} · ${formatBillingPeriod(start, end)}`}
      footer={<>
        {save.error && <ErrorBlock error={save.error} />}
        <Button variant="outline" disabled={save.isPending} onClick={onClose}>Đóng</Button>
        <ActionButton type="submit" form="lease-payment" loading={save.isPending} disabled={blocked}>
          {due ? 'Xác nhận đã thu đủ' : 'Xác nhận tất toán'}
        </ActionButton>
      </>}>
      <form className="space-y-4" id="lease-payment" onSubmit={(event) => {
        event.preventDefault();
        if (blocked || !parsed.success || save.isPending) return;
        save.mutate({ id: lease.id, body: parsed.data }, { onSuccess: () => {
          toast.success(surplus === 'carry' ? 'Đã ghi nhận và chuyển tiền dư sang kỳ sau' : 'Đã ghi nhận thanh toán');
          onClose();
        } });
      }}>
        <div className="space-y-1 rounded-xl bg-muted p-3 text-sm tabular-nums">
          <p className="text-xs text-muted-foreground">{invoice?.number}</p>
          {!!credit && <p>Chi phí {formatVND(total!)} · Dư kỳ trước {formatVND(credit)}</p>}
          <p className="flex flex-wrap justify-between gap-1 font-semibold text-primary">Cần thu <span>{formatVND(due)}</span></p>
        </div>
        {options.error && <ErrorBlock error={options.error} />}
        {lines.map((line, index) => {
          const option = active.find((item) => item.id === line.choice);
          return (
            <div key={index} className="space-y-3 rounded-xl border p-3">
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
              <FormField label="Số tiền nhận">
                <MoneyInput required value={moneyText(line.amount)}
                  onChange={(value) => update(index, { amount: moneyValue(value) ?? 0 })} />
              </FormField>
              <FormField label="Mã giao dịch hoặc ghi chú">
                <Input maxLength={160} value={line.reference} onChange={(event) => update(index, { reference: event.target.value })} />
              </FormField>
            </div>
          );
        })}
        {!!due && <>
          <p className="text-xs text-muted-foreground">Ghi chú dùng nội bộ. Không nhập số thẻ hoặc mã bảo mật.
            {!options.isLoading && !active.some((item) => item.account) && ' Để nhận chuyển khoản, chủ cần thêm tài khoản tại Phương thức thu.'}
          </p>
          {lines.length < 20 && <Button variant="outline" type="button" className="w-full" onClick={() => {
            setLines([...lines, emptyLine(Math.max(-difference, 0))]);
            setAction(undefined);
          }}><Plus /> Thêm khoản thu</Button>}
        </>}
        <div className="space-y-2 rounded-xl bg-muted p-3 text-sm tabular-nums" aria-live="polite">
          <div className="flex justify-between gap-2">Khách đưa <b>{formatVND(amounts.tendered)}</b></div>
          {difference < 0 && <p className="text-destructive">Còn thiếu {formatVND(-difference)}</p>}
          {difference > 0 && <>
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
          {difference >= 0 && <div className="flex justify-between gap-2 font-semibold text-primary">Thực thu <span>{formatVND(amounts.received)}</span></div>}
          {difference >= 0 && <FormError message={amounts.error} />}
          {!parsed.success && lines.every((line) => line.choice) && <FormError message={parsed.error.issues[0]?.message} />}
        </div>
        {stale && !save.isPending && <FormError message="Hợp đồng vừa thay đổi. Hãy đóng và kiểm tra lại." />}
      </form>
    </AppDialog>
  );
}
