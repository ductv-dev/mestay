import { bulkRoomsSchema, roomSequence, type BulkRoomsInput, type BulkRoomsResult, type PropertyDetail } from '@mestay/shared';
import { useState } from 'react';
import { toast } from 'sonner';
import { ActionButton } from '@/components/common/action-button';
import { AppDialog } from '@/components/common/app-dialog';
import { FormField, FormError } from '@/components/common/form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, errorMessage } from '@/lib/api';
import { useActionMutation } from '@/lib/use-action-mutation';

export function BulkRoomsDialog({ property, onClose, onSaved }: {
  property: PropertyDetail;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const [form, setForm] = useState({ prefix: 'P', firstFloor: '1', floors: '1', roomsPerFloor: '5' });
  const input = bulkRoomsSchema.safeParse({
    propertyId: property.id, prefix: form.prefix, firstFloor: Number(form.firstFloor),
    floors: Number(form.floors), roomsPerFloor: Number(form.roomsPerFloor),
  });
  const numbers = input.success ? roomSequence(input.data) : [];
  const existing = new Set(property.rooms.map((room) => room.name));
  const skipped = numbers.filter((room) => existing.has(room.name));
  const count = numbers.length - skipped.length;
  const save = useActionMutation({
    mutationFn: (body: BulkRoomsInput) => api<BulkRoomsResult>('/rooms/bulk', { method: 'POST', body }),
    onSuccess: async ({ created, skipped }) => {
      await onSaved();
      toast.success(`Đã tạo ${created} phòng, bỏ qua ${skipped} phòng có sẵn.`);
      onClose();
    },
  });
  const field = (key: keyof typeof form) => ({
    value: form[key], onChange: (event: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: event.target.value }),
  });
  const preview = numbers.length <= 10 ? numbers : [...numbers.slice(0, 5), ...numbers.slice(-3)];
  return (
    <AppDialog open title="Tạo phòng hàng loạt" description={property.name} busy={save.isPending} onClose={onClose}
      footer={<>
        <Button variant="outline" onClick={onClose}>Hủy</Button>
        <ActionButton form="bulk-rooms" type="submit" loading={save.isPending} disabled={!count}>Tạo {count} phòng</ActionButton>
      </>}>
      <form id="bulk-rooms" className="grid grid-cols-2 gap-4" onSubmit={(event) => {
        event.preventDefault();
        if (input.success && count) save.mutate(input.data);
      }}>
        <FormField label="Tiền tố"><Input {...field('prefix')} maxLength={36} placeholder="P" /></FormField>
        <FormField label="Tầng bắt đầu"><Input {...field('firstFloor')} required type="number" min={1} max={99} /></FormField>
        <FormField label="Số tầng"><Input {...field('floors')} required type="number" min={1} max={99} /></FormField>
        <FormField label="Số phòng mỗi tầng"><Input {...field('roomsPerFloor')} required type="number" min={1} max={99} /></FormField>
        <div className="col-span-2 space-y-2 rounded-xl bg-muted/60 p-3 text-sm wrap-anywhere">
          {input.success ? <>
            <h3 className="font-semibold">Xem trước · {numbers.length} số phòng</h3>
            <p>{preview.map((room, index) => (
              <span key={room.name}>
                {index === 5 && numbers.length > 10 ? ' … ' : index ? ', ' : ''}
                <span className={existing.has(room.name) ? 'text-muted-foreground line-through' : ''}>{room.name}</span>
              </span>
            ))}</p>
            {skipped.length > 0 && <p className="text-amber-800">Bỏ qua {skipped.length} phòng có sẵn gồm {skipped.slice(0, 5).map((room) => room.name).join(', ')}{skipped.length > 5 && '…'}</p>}
          </> : <p>Nhập số nguyên từ 1 đến 99. Tầng cuối tối đa là 99.</p>}
        </div>
        {save.error && <div className="col-span-2"><FormError message={errorMessage(save.error)} /></div>}
      </form>
    </AppDialog>
  );
}
