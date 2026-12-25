import {
  DEFAULT_TURNOVER_MINUTES,
  durationText,
  hourlyCombosSchema,
  MAX_HOURLY_COMBOS,
  MAX_TURNOVER_MINUTES,
  type HourlyCombo,
  type HourlyComboInput,
  type PropertySummary,
} from '@mestay/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ActionButton } from '@/components/common/action-button';
import { AppDialog } from '@/components/common/app-dialog';
import { FormError, FormField, MoneyInput, moneyText, moneyValue } from '@/components/common/form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { api, errorMessage } from '@/lib/api';
import { formatVND } from '@/lib/format';
import { useActionMutation } from '@/lib/use-action-mutation';

/** Một dòng combo trong form: giữ chuỗi người dùng gõ, đổi sang số khi lưu. */
interface ComboRow {
  key: number;
  name: string;
  /** minutes: theo số giờ kể từ lúc nhận; until: trả phòng giờ cố định. */
  kind: 'minutes' | 'until';
  hours: string;
  endTime: string;
  price: string;
  extraHourPrice: string;
  startFrom: string;
  startTo: string;
}

let nextKey = 0;
const row = (combo?: Partial<HourlyCombo>): ComboRow => ({
  key: nextKey++,
  name: combo?.name ?? '',
  kind: combo?.endTime ? 'until' : 'minutes',
  hours: combo?.minutes ? String(combo.minutes / 60).replace('.', ',') : '',
  endTime: combo?.endTime ?? '12:00',
  price: moneyText(combo?.price),
  extraHourPrice: moneyText(combo?.extraHourPrice),
  startFrom: combo?.startFrom ?? '',
  startTo: combo?.startTo ?? '',
});

/** Combo mẫu thường gặp ở homestay theo giờ; chủ nhập giá rồi sửa theo cách bán của mình. */
const SAMPLES: Partial<HourlyCombo>[] = [
  { name: 'Combo 2 giờ', minutes: 120 },
  { name: 'Combo 3 giờ', minutes: 180 },
  { name: 'Qua đêm', endTime: '12:00', startFrom: '20:00', startTo: '02:00' },
];

function toInput(r: ComboRow): HourlyComboInput {
  const hours = Number(r.hours.replace(',', '.'));
  return {
    name: r.name,
    price: moneyValue(r.price) ?? Number.NaN,
    minutes: r.kind === 'minutes' ? (r.hours.trim() && Number.isFinite(hours) ? Math.round(hours * 60) : Number.NaN) : null,
    endTime: r.kind === 'until' ? r.endTime : null,
    startFrom: r.startFrom || null,
    startTo: r.startTo || null,
    extraHourPrice: moneyValue(r.extraHourPrice),
  };
}

/** "3 giờ · 250.000 ₫ · thêm giờ 50.000 ₫" để xem nhanh trên trang tòa. */
export function comboText(combo: HourlyCombo): string {
  return [
    combo.minutes !== null ? durationText(combo.minutes) : `Trả ${combo.endTime}`,
    formatVND(combo.price),
    combo.startFrom && `nhận ${combo.startFrom}–${combo.startTo}`,
    combo.extraHourPrice !== null && `thêm giờ ${formatVND(combo.extraHourPrice)}`,
  ].filter(Boolean).join(' · ');
}

/** Combo thuê giờ và thời gian dọn phòng của tòa. Sửa combo không đổi các lượt đã đặt. */
export function HourlySettingsDialog({ property, onClose, onSaved }: {
  property: Pick<PropertySummary, 'id' | 'name' | 'hourlyCombos' | 'turnoverMinutes'>;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const [rows, setRows] = useState<ComboRow[]>(() => (property.hourlyCombos ?? []).map((combo) => row(combo)));
  const [turnover, setTurnover] = useState(String(property.turnoverMinutes ?? DEFAULT_TURNOVER_MINUTES));
  const [validation, setValidation] = useState('');
  const save = useActionMutation({
    mutationFn: (body: { hourlyCombos: HourlyCombo[]; turnoverMinutes: number }) =>
      api(`/properties/${property.id}`, { method: 'PATCH', body }),
    onSuccess: async () => {
      await onSaved();
      toast.success('Đã lưu cài đặt thuê giờ');
      onClose();
    },
  });

  const update = (key: number, patch: Partial<ComboRow>) =>
    setRows((list) => list.map((item) => (item.key === key ? { ...item, ...patch } : item)));

  function submit() {
    if (save.isPending) return;
    const minutes = Number(turnover);
    if (!turnover.trim() || !Number.isInteger(minutes) || minutes < 0 || minutes > MAX_TURNOVER_MINUTES) {
      setValidation(`Thời gian dọn phòng từ 0 đến ${MAX_TURNOVER_MINUTES} phút`);
      return;
    }
    const missingPrice = rows.find((r) => moneyValue(r.price) === null);
    if (missingPrice) {
      setValidation(`Nhập giá cho ${missingPrice.name || 'combo chưa đặt tên'}`);
      return;
    }
    const parsed = hourlyCombosSchema.safeParse(rows.map(toInput));
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const index = typeof issue?.path[0] === 'number' ? issue.path[0] : -1;
      const name = index >= 0 ? rows[index]?.name || `Combo ${index + 1}` : '';
      setValidation(issue?.code === 'invalid_type' ? `Kiểm tra số giờ của ${name}` : [name, issue?.message].filter(Boolean).join(': '));
      return;
    }
    setValidation('');
    save.mutate({ hourlyCombos: parsed.data, turnoverMinutes: minutes });
  }

  return (
    <AppDialog open size="xl" busy={save.isPending} onClose={onClose}
      title={`Thuê giờ · ${property.name}`}
      description="Tự đặt combo theo cách bán của tòa. Khi tạo lượt thuê giờ, chọn combo sẽ điền sẵn giờ trả và giá; sửa combo không đổi các lượt đã đặt."
      footer={<>
        <FormError message={validation || (save.error ? errorMessage(save.error) : null)} />
        <Button variant="outline" disabled={save.isPending} onClick={onClose}>Đóng</Button>
        <ActionButton type="submit" form="hourly-settings" loading={save.isPending}>Lưu</ActionButton>
      </>}>
      <form id="hourly-settings" className="min-w-0 space-y-4" onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <FormField label="Thời gian dọn phòng (phút)" htmlFor="turnover"
          hint="Phòng được giữ thêm sau mỗi lượt để dọn. Áp cho lượt tạo hoặc sửa từ bây giờ; khách theo đêm chỉ giữ trong khoảng giữa giờ trả và giờ nhận.">
          <Input id="turnover" type="number" inputMode="numeric" min={0} max={MAX_TURNOVER_MINUTES} step={5}
            className="w-32" value={turnover} onChange={(e) => setTurnover(e.target.value)} />
        </FormField>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Combo ({rows.length})</h3>
            <div className="flex flex-wrap gap-2">
              {!rows.length && (
                <Button type="button" variant="outline" onClick={() => setRows(SAMPLES.map((combo) => row(combo)))}>
                  Dùng combo mẫu
                </Button>
              )}
              <Button type="button" variant="outline" disabled={rows.length >= MAX_HOURLY_COMBOS}
                onClick={() => setRows((list) => [...list, row()])}>
                <Plus /> Thêm combo
              </Button>
            </div>
          </div>
          {!rows.length && (
            <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
              Chưa có combo. Lễ tân vẫn tạo được lượt thuê giờ bằng cách tự chọn giờ nhận, giờ trả và nhập tiền.
            </p>
          )}
          {rows.map((r, index) => (
            <fieldset key={r.key} className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-3 rounded-xl border bg-muted/30 p-3 sm:grid-cols-4">
              <legend className="sr-only">Combo {index + 1}</legend>
              <FormField label="Tên combo" htmlFor={`combo-name-${r.key}`} className="col-span-2 sm:col-span-3">
                <Input id={`combo-name-${r.key}`} value={r.name} maxLength={60} placeholder="Combo 3 giờ"
                  onChange={(e) => update(r.key, { name: e.target.value })} />
              </FormField>
              <div className="col-span-2 flex items-end justify-end sm:col-span-1">
                <Button type="button" variant="ghost" className="text-destructive" aria-label={`Xóa ${r.name || `combo ${index + 1}`}`}
                  onClick={() => setRows((list) => list.filter((item) => item.key !== r.key))}>
                  <Trash2 /> Xóa
                </Button>
              </div>
              <ToggleGroup type="single" variant="outline" className="col-span-2 w-full sm:col-span-4" aria-label="Cách tính giờ trả"
                value={r.kind} onValueChange={(value) => value && update(r.key, { kind: value as ComboRow['kind'] })}>
                <ToggleGroupItem value="minutes" className="flex-1 data-[state=on]:border-primary data-[state=on]:bg-primary/10 data-[state=on]:text-primary">
                  Theo số giờ
                </ToggleGroupItem>
                <ToggleGroupItem value="until" className="flex-1 data-[state=on]:border-primary data-[state=on]:bg-primary/10 data-[state=on]:text-primary">
                  Trả phòng giờ cố định
                </ToggleGroupItem>
              </ToggleGroup>
              {r.kind === 'minutes' ? (
                <FormField label="Số giờ" htmlFor={`combo-hours-${r.key}`} hint="Ví dụ 2 hoặc 1,5">
                  <Input id={`combo-hours-${r.key}`} inputMode="decimal" value={r.hours}
                    onChange={(e) => update(r.key, { hours: e.target.value.replace(/[^\d,.]/g, '') })} />
                </FormField>
              ) : (
                <FormField label="Giờ trả" htmlFor={`combo-end-${r.key}`} hint="Qua nửa đêm thì là hôm sau">
                  <Input id={`combo-end-${r.key}`} type="time" value={r.endTime} required
                    onChange={(e) => update(r.key, { endTime: e.target.value })} />
                </FormField>
              )}
              <FormField label="Giá combo" htmlFor={`combo-price-${r.key}`}>
                <MoneyInput id={`combo-price-${r.key}`} value={r.price} onChange={(price) => update(r.key, { price })} />
              </FormField>
              <FormField label="Phụ thu mỗi giờ thêm" htmlFor={`combo-extra-${r.key}`} hint="Bỏ trống nếu không bán thêm giờ"
                className="col-span-2">
                <MoneyInput id={`combo-extra-${r.key}`} value={r.extraHourPrice} onChange={(extraHourPrice) => update(r.key, { extraHourPrice })} />
              </FormField>
              <FormField label="Nhận từ" htmlFor={`combo-from-${r.key}`} hint="Bỏ trống: nhận giờ nào cũng được">
                <Input id={`combo-from-${r.key}`} type="time" value={r.startFrom} onChange={(e) => update(r.key, { startFrom: e.target.value })} />
              </FormField>
              <FormField label="Đến" htmlFor={`combo-to-${r.key}`}>
                <Input id={`combo-to-${r.key}`} type="time" value={r.startTo} onChange={(e) => update(r.key, { startTo: e.target.value })} />
              </FormField>
            </fieldset>
          ))}
        </div>
      </form>
    </AppDialog>
  );
}
