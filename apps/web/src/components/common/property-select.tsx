import type { PropertySummary } from '@mestay/shared';
import { AppSelect } from '@/components/common/app-select';
import { cn } from '@/lib/utils';

/** Ô chọn tòa; đổi màu khi đang lọc một tòa để thấy ngay trang đang không hiện tất cả. */
export function PropertySelect({ id, value, onChange, properties, className, triggerClassName }: {
  id?: string;
  value: string;
  onChange: (propertyId: string) => void;
  properties: PropertySummary[];
  className?: string;
  triggerClassName?: string;
}) {
  return (
    <AppSelect
      id={id}
      aria-label="Tòa"
      className={cn('sm:min-w-44', className)}
      triggerClassName={cn(value && 'border-primary/60 bg-primary/5 font-medium text-primary', triggerClassName)}
      value={value}
      onValueChange={onChange}
      searchPlaceholder="Tìm tòa…"
      options={[{ value: '', label: 'Tất cả tòa' }, ...properties.map((p) => ({ value: p.id, label: p.name }))]}
    />
  );
}
