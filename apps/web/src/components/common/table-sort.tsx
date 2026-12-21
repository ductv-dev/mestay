import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { useState } from 'react';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { cn } from '@/lib/utils';

type Value = string | number | boolean | null | undefined;
const collator = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' });

export function compareValues(a: Value, b: Value, descending: boolean) {
  if (a == null || a === '') return b == null || b === '' ? 0 : 1;
  if (b == null || b === '') return -1;
  const result = typeof a === 'number' && typeof b === 'number' ? a - b : collator.compare(String(a), String(b));
  return descending ? -result : result;
}

export function useTableSort<T, K extends string>(items: T[], fields: Record<K, (item: T) => Value>) {
  const [order, setOrder] = useState<{ key: K; desc: boolean } | null>(null);
  const rows = order ? [...items].sort((a, b) => compareValues(fields[order.key](a), fields[order.key](b), order.desc)) : items;
  function header(key: K, className?: string) {
    const active = order?.key === key;
    const Icon = !active ? ArrowUpDown : order.desc ? ArrowDown : ArrowUp;
    return (
      <th scope="col" className={cn('h-11 px-2 font-medium whitespace-nowrap text-muted-foreground', className)}
        aria-sort={active ? order.desc ? 'descending' : 'ascending' : 'none'}>
        <button type="button" className={cn('inline-flex min-h-10 items-center gap-1 hover:text-primary', active && 'font-semibold text-primary')}
          onClick={() => setOrder(!active ? { key, desc: false } : order.desc ? null : { key, desc: true })}>
          {key}<Icon className="size-3.5" aria-hidden />
        </button>
      </th>
    );
  }
  function picker(className?: string) {
    return (
      <NativeSelect aria-label="Sắp xếp" className={className} value={order ? (order.desc ? '-' : '+') + order.key : ''}
        onChange={({ target: { value } }) => setOrder(value ? { key: value.slice(1) as K, desc: value.startsWith('-') } : null)}>
        <NativeSelectOption value="">Sắp xếp mặc định</NativeSelectOption>
        {Object.keys(fields).flatMap((key) => ['+', '-'].map((dir) =>
          <NativeSelectOption key={dir + key} value={dir + key}>{key} {dir === '+' ? '↑ tăng dần' : '↓ giảm dần'}</NativeSelectOption>))}
      </NativeSelect>
    );
  }
  return { rows, header, picker };
}
