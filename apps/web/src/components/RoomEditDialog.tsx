import {
  effectiveRentalMode, RENTAL_LABELS, RENTAL_MODES, roomUpdateSchema,
  type ExtraInfoItem, type PropertyFeature, type RentalMode, type Room, type RoomUpdate,
} from '@mestay/shared';
import { useState, type FormEvent } from 'react';
import { cleanExtraInfo, ExtraInfoEditor } from '@/components/ExtraInfoEditor';
import { ActionButton } from '@/components/common/action-button';
import { AppDialog } from '@/components/common/app-dialog';
import { AppSelect } from '@/components/common/app-select';
import { FormError, FormField, MoneyInput, moneyText, moneyValue } from '@/components/common/form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { api, errorMessage } from '@/lib/api';
import { useFormChanged } from '@/lib/form-changes';
import { useActionMutation } from '@/lib/use-action-mutation';

const numOrNull = (s: string) => (s.trim() === '' ? null : Number(s));

export function RoomEditDialog({ room, propertyFeatures, onClose, onSaved }: {
  room: Room;
  /** Tính năng của tòa: phòng chỉ chọn riêng hình thức thuê khi tòa bật cả thuê ngày và thuê tháng. */
  propertyFeatures: readonly PropertyFeature[];
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const bothRentals = propertyFeatures.includes('daily') && propertyFeatures.includes('monthly');
  const [rentalMode, setRentalMode] = useState<RentalMode>(room.rentalMode);
  const [form, setForm] = useState({
    name: room.name,
    floor: room.floor?.toString() ?? '',
    capacity: room.capacity?.toString() ?? '',
    basePrice: moneyText(room.basePrice),
    wifiName: room.wifiName ?? '',
    wifiPassword: room.wifiPassword ?? '',
    doorCode: room.doorCode ?? '',
    washerFloor: room.washerFloor?.toString() ?? '',
    dryerFloor: room.dryerFloor?.toString() ?? '',
    notes: room.notes ?? '',
  });
  const [extraInfo, setExtraInfo] = useState<ExtraInfoItem[]>(room.extraInfo);
  const save = useActionMutation({
    mutationFn: (body: RoomUpdate) => api(`/rooms/${room.id}`, { method: 'PATCH', body }),
    onSuccess: async () => {
      await onSaved();
      onClose();
    },
  });
  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value })),
  });

  const payload = {
    rentalMode,
    name: form.name,
    floor: numOrNull(form.floor),
    capacity: numOrNull(form.capacity),
    basePrice: moneyValue(form.basePrice),
    wifiName: form.wifiName,
    wifiPassword: form.wifiPassword,
    doorCode: form.doorCode,
    washerFloor: numOrNull(form.washerFloor),
    dryerFloor: numOrNull(form.dryerFloor),
    notes: form.notes,
    extraInfo: cleanExtraInfo(extraInfo),
  };
  const changed = useFormChanged(roomUpdateSchema, payload);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (changed && !save.isPending) save.mutate(payload);
  }

  return (
    <AppDialog
      open
      busy={save.isPending}
      onClose={onClose}
      title={`Sửa phòng ${room.name}`}
      size="lg"
      footer={
        <>
          <Button variant="outline" disabled={save.isPending} onClick={onClose}>
            Đóng
          </Button>
          <ActionButton loading={save.isPending} type="submit" form="room-form" disabled={!changed}>
            Lưu
          </ActionButton>
        </>
      }
    >
      <form id="room-form" className="space-y-4" onSubmit={onSubmit}>
        <FormError message={save.error ? errorMessage(save.error) : null} />
        <div className="grid gap-4 sm:grid-cols-3">
          <FormField label="Số phòng">
            <Input {...field('name')} required />
          </FormField>
          <FormField label="Tầng">
            <Input type="number" {...field('floor')} />
          </FormField>
          <FormField label="Sức chứa (khách)">
            <Input type="number" min={1} {...field('capacity')} />
          </FormField>
          <FormField label="Giá gốc / đêm">
            <MoneyInput value={form.basePrice} onChange={(v) => setForm((f) => ({ ...f, basePrice: v }))} />
          </FormField>
          <FormField label="Tên wifi">
            <Input {...field('wifiName')} />
          </FormField>
          <FormField label="Mật khẩu wifi">
            <Input {...field('wifiPassword')} />
          </FormField>
          <FormField label="Mã cửa / hộp khóa">
            <Input {...field('doorCode')} />
          </FormField>
          <FormField label="Máy giặt ở tầng">
            <Input type="number" {...field('washerFloor')} />
          </FormField>
          <FormField label="Máy sấy ở tầng">
            <Input type="number" {...field('dryerFloor')} />
          </FormField>
          <FormField label="Hình thức cho thuê" className="sm:col-span-3" hint={bothRentals
            ? `Chỉ áp dụng cho lượt thuê mới. Booking và hợp đồng đã có vẫn giữ nguyên.${propertyFeatures.includes('hourly') ? ' Phòng nhận thuê ngày thì nhận cả thuê giờ.' : ''}`
            : 'Tòa không bật cả thuê ngày và thuê tháng nên mọi phòng theo tòa. Đổi trong Sửa thông tin tòa.'}>
            {bothRentals ? (
              <AppSelect className="w-full" value={rentalMode} onValueChange={(v) => setRentalMode(v as RentalMode)}
                options={RENTAL_MODES.map((mode) => ({ value: mode, label: RENTAL_LABELS[mode] }))} />
            ) : (
              <p className="text-sm font-medium">{RENTAL_LABELS[effectiveRentalMode(propertyFeatures, room.rentalMode)]}</p>
            )}
          </FormField>
          <FormField label="Ghi chú" className="sm:col-span-3">
            <Textarea rows={2} {...field('notes')} />
          </FormField>
        </div>
        <ExtraInfoEditor value={extraInfo} onChange={setExtraInfo} />
      </form>
    </AppDialog>
  );
}
