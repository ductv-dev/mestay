import { leaseDefaultsSchema, type LeaseDefaults, type PropertySummary } from '@mestay/shared';
import { useState } from 'react';
import { toast } from 'sonner';
import { ActionButton } from '@/components/common/action-button';
import { AppDialog } from '@/components/common/app-dialog';
import { FormError } from '@/components/common/form';
import { Button } from '@/components/ui/button';
import { api, errorMessage } from '@/lib/api';
import { useActionMutation } from '@/lib/use-action-mutation';
import { UtilityFields } from './LeasePriceFields';

export const emptyLeaseDefaults: LeaseDefaults = {
  electricityRate: 0, waterRate: 0, waterPerPerson: false, waterMetered: false, serviceFee: 0, otherFees: [],
};

/** Đơn giá thuê tháng mặc định của tòa: điền sẵn khi tạo hợp đồng mới, không đổi hợp đồng đang chạy. */
export function LeaseDefaultsDialog({ property, onClose, onSaved }: {
  property: Pick<PropertySummary, 'id' | 'name' | 'leaseDefaults'>;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const [prices, setPrices] = useState<LeaseDefaults>(property.leaseDefaults ?? emptyLeaseDefaults);
  const [validation, setValidation] = useState('');
  const save = useActionMutation({
    mutationFn: (leaseDefaults: LeaseDefaults | null) =>
      api(`/properties/${property.id}`, { method: 'PATCH', body: { leaseDefaults } }),
    onSuccess: async (_, leaseDefaults) => {
      await onSaved();
      toast.success(leaseDefaults ? 'Đã lưu đơn giá thuê tháng mặc định' : 'Đã bỏ đơn giá thuê tháng mặc định');
      onClose();
    },
  });

  function submit() {
    if (save.isPending) return;
    const parsed = leaseDefaultsSchema.safeParse(prices);
    if (!parsed.success) {
      setValidation(parsed.error.issues[0]?.message ?? 'Kiểm tra lại đơn giá');
      return;
    }
    setValidation('');
    save.mutate(parsed.data);
  }

  return (
    <AppDialog open size="lg" busy={save.isPending} onClose={onClose}
      title={`Đơn giá thuê tháng · ${property.name}`}
      description="Điền sẵn khi tạo hợp đồng mới ở tòa này. Hợp đồng đang chạy giữ đơn giá riêng."
      footer={<>
        <FormError message={validation || (save.error ? errorMessage(save.error) : null)} />
        {property.leaseDefaults && (
          <Button variant="ghost" className="text-destructive sm:mr-auto" disabled={save.isPending}
            onClick={() => save.mutate(null)}>Bỏ đơn giá mặc định</Button>
        )}
        <Button variant="outline" disabled={save.isPending} onClick={onClose}>Đóng</Button>
        <ActionButton type="submit" form="lease-defaults" loading={save.isPending}>Lưu</ActionButton>
      </>}>
      <form id="lease-defaults" className="grid min-w-0 grid-cols-2 gap-3"
        onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <UtilityFields prices={prices} onChange={setPrices} />
      </form>
    </AppDialog>
  );
}
