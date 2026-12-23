import type { PropertySummary } from '@mestay/shared';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { cn } from '@/lib/utils';

/** Ô chọn tòa; đổi màu khi đang lọc một tòa để thấy ngay trang đang không hiện tất cả. */
export function PropertySelect({ id, value, onChange, properties, className }: {
  id?: string;
  value: string;
  onChange: (propertyId: string) => void;
  properties: PropertySummary[];
  className?: string;
}) {
  return (
    <NativeSelect
      id={id}
      className={cn(value && '[&>select]:border-primary/60 [&>select]:bg-primary/5 [&>select]:font-medium', className)}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      aria-label="Tòa"
    >
      <NativeSelectOption value="">Tất cả tòa</NativeSelectOption>
      {properties.map((p) => (
        <NativeSelectOption key={p.id} value={p.id}>
          {p.name}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}
