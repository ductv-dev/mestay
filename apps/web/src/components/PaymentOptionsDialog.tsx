import {
  PAYMENT_LABELS, PAYMENT_METHODS, paymentOptionSchema, type PaymentMethod, type PaymentOption,
} from '@mestay/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ActionButton } from '@/components/common/action-button';
import { AppDialog } from '@/components/common/app-dialog';
import { useConfirm } from '@/components/common/confirm';
import { FormError, FormField } from '@/components/common/form';
import { ErrorBlock, LoadingBlock } from '@/components/common/page';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { usePaymentOptions, useProperties, useSavePaymentOption } from '@/lib/queries';

export function PaymentOptionsDialog({ propertyId, onClose }: { propertyId: string; onClose: () => void }) {
  const properties = useProperties();
  const [selection, setSelection] = useState(propertyId);
  const current = selection || properties.data?.[0]?.id || '';
  const [adding, setAdding] = useState(false);
  const query = usePaymentOptions(current);
  const save = useSavePaymentOption(current);
  const { confirm, element } = useConfirm();
  const [method, setMethod] = useState<PaymentMethod>('transfer');
  const [error, setError] = useState('');

  async function remove(option: PaymentOption) {
    const result = await confirm({
      title: 'Ngừng dùng phương thức này?',
      description: `${option.label} sẽ ẩn khỏi danh sách khi thu tiền. Các khoản đã thu vẫn giữ thông tin cũ.`,
      destructive: true, confirmText: 'Ngừng dùng',
    });
    if (result !== null) save.mutate({ remove: option.id });
  }

  function toggle(show: boolean) {
    setAdding(show);
    setMethod('transfer');
    setError('');
    save.reset();
  }

  return (
    <AppDialog open title="Phương thức thu tiền" description="Quản lý tài khoản nhận và phương thức riêng của từng tòa."
      onClose={onClose} busy={save.isPending} footer={<>
        {save.error && <ErrorBlock error={save.error} />}
        <Button variant="outline" disabled={save.isPending} onClick={() => adding ? toggle(false) : onClose()}>
          {adding ? 'Quay lại' : 'Đóng'}
        </Button>
        {adding ? <ActionButton form="payment-option" type="submit" loading={save.isPending}>Lưu phương thức</ActionButton>
          : <Button disabled={!current || save.isPending} onClick={() => toggle(true)}><Plus /> Thêm phương thức</Button>}
      </>}>
      {element}
      <FormField label="Tòa áp dụng">
        <NativeSelect className="w-full" disabled={adding} value={current}
          onChange={(event) => { setSelection(event.target.value); save.reset(); }}>
          {properties.data?.map((property) => (
            <NativeSelectOption key={property.id} value={property.id}>{property.name}</NativeSelectOption>
          ))}
        </NativeSelect>
      </FormField>
      {adding ? (
        <form id="payment-option" className="mt-4 space-y-4" onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const parsed = paymentOptionSchema.safeParse({
            method, label: data.get('label'),
            account: method === 'transfer' ? {
              bank: data.get('bank'), number: data.get('number'), beneficiary: data.get('beneficiary'),
            } : undefined,
          });
          if (!parsed.success) return setError(parsed.error.issues[0]!.message);
          setError('');
          save.mutate(parsed.data, { onSuccess: () => { toggle(false); toast.success('Đã lưu phương thức thu tiền'); } });
        }}>
          <FormField label="Loại thanh toán">
            <NativeSelect className="w-full" value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)}>
              {PAYMENT_METHODS.map((key) => <NativeSelectOption key={key} value={key}>{PAYMENT_LABELS[key]}</NativeSelectOption>)}
            </NativeSelect>
          </FormField>
          <FormField label="Tên hiển thị">
            <Input required name="label" placeholder={method === 'transfer' ? 'Ví dụ Vietcombank chủ nhà' : 'Tên để nhân viên chọn'} maxLength={60} />
          </FormField>
          {method === 'transfer' && <>
            <FormField label="Ngân hàng"><Input name="bank" required maxLength={80} /></FormField>
            <FormField label="Số tài khoản"><Input name="number" required maxLength={40} autoComplete="off" /></FormField>
            <FormField label="Tên người thụ hưởng"><Input name="beneficiary" required maxLength={120} /></FormField>
          </>}
          <FormError message={error} />
        </form>
      ) : <>
        <p className="my-3 text-sm text-muted-foreground">
          Có sẵn tiền mặt, thẻ, ví điện tử và phương thức khác. Thêm tài khoản ngân hàng để nhận chuyển khoản.
        </p>
        {query.error ? <ErrorBlock error={query.error} /> : query.isLoading ? <LoadingBlock /> :
          <ul className="divide-y">
            {query.data?.map((option) => (
              <li key={option.id} className="flex items-center justify-between gap-2 py-3 text-sm">
                <div className="min-w-0 wrap-anywhere">
                  <b>{option.label}</b> · {PAYMENT_LABELS[option.method]}
                  {option.account && <p>{option.account.bank} · {option.account.number}<br />{option.account.beneficiary}</p>}
                </div>
                <Button size="icon" variant="ghost" aria-label={`Ngừng dùng ${option.label}`} onClick={() => remove(option)}><Trash2 /></Button>
              </li>
            ))}
          </ul>}
      </>}
    </AppDialog>
  );
}
