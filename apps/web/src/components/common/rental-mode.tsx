import { RENTAL_LABELS, RENTAL_MODES, type RentalMode } from '@mestay/shared';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { FormField } from './form';

export function RentalModeField({ value, onChange, disabled }: {
  value: RentalMode;
  onChange: (mode: RentalMode) => void;
  disabled?: boolean;
}) {
  return (
    <FormField label="Hình thức cho thuê" className="w-44 max-w-full">
      <NativeSelect className="w-full" value={value} disabled={disabled}
        onChange={(event) => onChange(event.target.value as RentalMode)}>
        {RENTAL_MODES.map((mode) => <NativeSelectOption key={mode} value={mode}>{RENTAL_LABELS[mode]}</NativeSelectOption>)}
      </NativeSelect>
    </FormField>
  );
}
