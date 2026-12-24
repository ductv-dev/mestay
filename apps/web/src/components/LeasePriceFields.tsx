import {
  LEASE_FEE_BASES, LEASE_FEE_BASIS_LABELS, MAX_LEASE_FEES, WATER_MODES, WATER_MODE_LABELS, waterModeOf, withWaterMode,
  type LeaseFee, type LeaseFeeBasis, type LeasePrices, type WaterMode,
} from '@mestay/shared';
import { Plus, Trash2 } from 'lucide-react';
import { AppSelect } from '@/components/common/app-select';
import { FormField, MoneyInput, moneyText, moneyValue } from '@/components/common/form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatNumber, formatVND } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Phần đơn giá dùng chung cho hợp đồng, từng kỳ và đơn giá mặc định của tòa (không gồm tiền phòng). */
export type UtilityPrices = Pick<LeasePrices, 'electricityRate' | 'waterRate' | 'waterPerPerson' | 'waterMetered' | 'serviceFee' | 'otherFees'>;

const WATER_RATE_LABELS: Record<WaterMode, string> = {
  room: 'Nước / phòng', person: 'Nước / người', meter: 'Giá nước / m³',
};
const AMOUNT_LABELS: Record<LeaseFeeBasis, string> = {
  room: 'Số tiền / phòng', person: 'Số tiền / người', unit: 'Đơn giá',
};
// Gợi ý nhanh các khoản hay gặp ở nhà trọ.
const FEE_PRESETS: Pick<LeaseFee, 'name' | 'per'>[] = [
  { name: 'Gửi xe', per: 'unit' }, { name: 'Internet', per: 'room' }, { name: 'Rác', per: 'person' },
];

/** Diễn giải ngắn đơn giá một khoản phí, ví dụ "100.000 đ × 2" hoặc "20.000 đ/người". */
export function feeRateText(fee: LeaseFee) {
  if (fee.per === 'unit') return `${formatVND(fee.amount)} × ${fee.quantity}`;
  return `${formatVND(fee.amount)}/${fee.per === 'person' ? 'người' : 'phòng'}`;
}

/** Nhãn dòng khoản phí trên bảng tính tiền của một kỳ. */
export function feeLineLabel(fee: LeaseFee, people: number) {
  if (fee.per === 'unit') return `${fee.name} · ${fee.quantity} × ${formatNumber(fee.amount)}`;
  if (fee.per === 'person') return `${fee.name} · ${people} người × ${formatNumber(fee.amount)}`;
  return fee.name;
}

export function waterRateText(prices: Pick<LeasePrices, 'waterRate' | 'waterPerPerson' | 'waterMetered'>) {
  const unit = prices.waterMetered ? 'm³' : prices.waterPerPerson ? 'người' : 'phòng';
  return `${formatVND(prices.waterRate)}/${unit}`;
}

export function UtilityFields<T extends UtilityPrices>({ prices, onChange }: { prices: T; onChange: (prices: T) => void }) {
  const mode = waterModeOf(prices);
  const money = (key: 'electricityRate' | 'waterRate' | 'serviceFee', label: string) => (
    <FormField label={label}>
      <MoneyInput value={moneyText(prices[key])} onChange={(value) => onChange({ ...prices, [key]: moneyValue(value) ?? 0 })} />
    </FormField>
  );
  return (
    <>
      {money('electricityRate', 'Giá điện / kWh')}
      {money('serviceFee', 'Phí dịch vụ')}
      <FormField label="Cách tính nước">
        <AppSelect className="w-full" value={mode} onValueChange={(value) => onChange(withWaterMode(prices, value as WaterMode))}
          options={WATER_MODES.map((key) => ({ value: key, label: WATER_MODE_LABELS[key] }))} />
      </FormField>
      {money('waterRate', WATER_RATE_LABELS[mode])}
      <FeeFields className="col-span-2" fees={prices.otherFees ?? []}
        onChange={(otherFees) => onChange({ ...prices, otherFees })} />
    </>
  );
}

export function FeeFields({ fees, onChange, className }: {
  fees: LeaseFee[];
  onChange: (fees: LeaseFee[]) => void;
  className?: string;
}) {
  const update = (index: number, patch: Partial<LeaseFee>) =>
    onChange(fees.map((fee, current) => current === index ? { ...fee, ...patch } : fee));
  const add = (preset: Pick<LeaseFee, 'name' | 'per'>) => onChange([...fees, { ...preset, amount: 0, quantity: 1 }]);
  const presets = FEE_PRESETS.filter((preset) =>
    !fees.some((fee) => fee.name.trim().toLowerCase() === preset.name.toLowerCase()));
  return (
    <div className={cn('min-w-0 space-y-2', className)}>
      <div>
        <h4 className="text-sm font-medium">Khoản phí khác</h4>
        <p className="text-xs text-muted-foreground">Thu cùng điện nước mỗi kỳ. Kỳ lẻ chia theo ngày như phí dịch vụ.</p>
      </div>
      {fees.map((fee, index) => (
        <div key={index} className="grid grid-cols-2 gap-2 rounded-lg border p-2">
          <div className="col-span-2 flex gap-2">
            <Input aria-label="Tên khoản phí" placeholder="Tên khoản, ví dụ Gửi xe" maxLength={60} required
              value={fee.name} onChange={(event) => update(index, { name: event.target.value })} />
            <Button type="button" variant="ghost" size="icon" aria-label={`Bỏ khoản ${fee.name || 'phí'}`}
              onClick={() => onChange(fees.filter((_, current) => current !== index))}>
              <Trash2 />
            </Button>
          </div>
          <FormField label="Cách tính">
            <AppSelect className="w-full" value={fee.per}
              onValueChange={(value) => update(index, { per: value as LeaseFeeBasis, quantity: 1 })}
              options={LEASE_FEE_BASES.map((key) => ({ value: key, label: LEASE_FEE_BASIS_LABELS[key] }))} />
          </FormField>
          <FormField label={AMOUNT_LABELS[fee.per]}>
            <MoneyInput value={moneyText(fee.amount)} onChange={(value) => update(index, { amount: moneyValue(value) ?? 0 })} />
          </FormField>
          {fee.per === 'unit' && (
            <FormField label="Số lượng" hint={fee.amount ? `Mỗi tháng ${formatVND(fee.amount * fee.quantity)}` : undefined}>
              <Input type="number" inputMode="numeric" min={1} max={99} required value={fee.quantity || ''}
                onChange={(event) => update(index, { quantity: Number(event.target.value) })} />
            </FormField>
          )}
        </div>
      ))}
      {fees.length < MAX_LEASE_FEES && (
        <div className="flex flex-wrap gap-2">
          {presets.map((preset) => (
            <Button key={preset.name} type="button" variant="outline" size="sm" onClick={() => add(preset)}>
              <Plus /> {preset.name}
            </Button>
          ))}
          <Button type="button" variant="outline" size="sm" onClick={() => add({ name: '', per: 'room' })}>
            <Plus /> Khoản khác
          </Button>
        </div>
      )}
    </div>
  );
}
