import { Check, ChevronDown, Search } from 'lucide-react';
import { Select as SelectPrimitive } from 'radix-ui';
import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { SelectContent, SelectItem } from '@/components/ui/select';
import { matchesSearch } from '@/lib/search';
import { cn } from '@/lib/utils';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
  /** Biểu tượng đứng trước nhãn, ở cả ô chọn và danh sách. */
  icon?: ReactNode;
}

/** Từ số mục này trở lên thì danh sách có ô tìm kiếm. */
export const SEARCH_FROM = 9;

// Radix Select không nhận giá trị rỗng cho một mục: dùng mã thay thế.
const EMPTY = '__empty__';

const triggerClass = cn(
  'flex h-10 w-full min-w-0 items-center justify-between gap-1.5 rounded-lg border border-input bg-transparent py-2 pr-2 pl-2.5 text-left text-base whitespace-nowrap transition-colors outline-none select-none md:text-sm',
  'focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50',
  'aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-placeholder:text-muted-foreground data-[state=open]:border-ring',
  '[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-4 dark:bg-input/30',
);
const itemClass = 'min-h-10 py-2 md:min-h-8 md:py-1.5';

export interface AppSelectProps {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  /** Hiện khi chưa chọn mục nào. */
  placeholder?: string;
  /** Mặc định: có ô tìm kiếm khi danh sách từ {@link SEARCH_FROM} mục. */
  searchable?: boolean;
  searchPlaceholder?: string;
  id?: string;
  'aria-label'?: string;
  'aria-invalid'?: boolean;
  disabled?: boolean;
  required?: boolean;
  /** Bố cục bên ngoài (độ rộng, cột lưới…). */
  className?: string;
  /** Kiểu của chính ô chọn (chiều cao, nền, màu khi đang lọc…). */
  triggerClassName?: string;
}

/**
 * Ô chọn một mục, kiểu shadcn/Radix. Danh sách dài có ô tìm kiếm không dấu,
 * dùng phím ↑/↓ và Enter. Giá trị rỗng ('') là một lựa chọn hợp lệ, ví dụ "Tất cả tòa".
 */
export function AppSelect(props: AppSelectProps) {
  const searchable = props.searchable ?? props.options.length >= SEARCH_FROM;
  return (
    <div data-slot="app-select-wrapper" className={cn('relative w-fit min-w-0', props.className)}>
      {searchable ? <SearchSelect {...props} /> : <PlainSelect {...props} />}
    </div>
  );
}

function OptionLabel({ option }: { option: SelectOption }) {
  return <>{option.icon}<span className="truncate">{option.label}</span></>;
}

function PlainSelect({ value, onValueChange, options, placeholder, id, disabled, required, triggerClassName, ...aria }: AppSelectProps) {
  const encode = (v: string) => (v === '' ? EMPTY : v);
  const hasEmpty = options.some((o) => o.value === '');
  return (
    <SelectPrimitive.Root
      value={value === '' && !hasEmpty ? '' : encode(value)}
      onValueChange={(next) => onValueChange(next === EMPTY ? '' : next)}
      disabled={disabled}
      required={required}
    >
      <SelectPrimitive.Trigger data-slot="app-select" id={id} aria-label={aria['aria-label']} aria-invalid={aria['aria-invalid']}
        className={cn(triggerClass, triggerClassName)}>
        <span className="flex min-w-0 items-center gap-1.5 truncate">
          <SelectPrimitive.Value placeholder={placeholder} />
        </span>
        <SelectPrimitive.Icon asChild>
          <ChevronDown className="text-muted-foreground" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectContent position="popper" collisionPadding={8} className="min-w-(--radix-select-trigger-width)">
        {options.map((option) => (
          <SelectItem key={option.value} value={encode(option.value)} disabled={option.disabled} className={itemClass}>
            <OptionLabel option={option} />
          </SelectItem>
        ))}
      </SelectContent>
    </SelectPrimitive.Root>
  );
}

/** Mục chọn được kế tiếp theo hướng `step`, -1 nếu không còn. */
export function nextEnabled(options: SelectOption[], from: number, step: 1 | -1) {
  for (let i = from; i >= 0 && i < options.length; i += step) if (!options[i]!.disabled) return i;
  return -1;
}

function SearchSelect({
  value, onValueChange, options, placeholder, searchPlaceholder = 'Tìm…', id, disabled, required, triggerClassName, ...aria
}: AppSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const listId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value);
  const visible = useMemo(() => options.filter((o) => matchesSearch(o.label, query)), [options, query]);

  function openChange(next: boolean) {
    setOpen(next);
    setQuery('');
    if (next) {
      const index = options.findIndex((o) => o.value === value);
      setActive(index >= 0 ? index : nextEnabled(options, 0, 1));
    }
  }

  function pick(option: SelectOption) {
    if (option.disabled) return;
    onValueChange(option.value);
    openChange(false);
  }

  function move(index: number) {
    if (index < 0) return;
    setActive(index);
    listRef.current?.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: 'nearest' });
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      move(nextEnabled(visible, active + step, step));
    } else if (event.key === 'Enter') {
      // Không gửi biểu mẫu chứa ô chọn; gõ tiếng Việt thì Enter có thể đang xác nhận chữ.
      event.preventDefault();
      if (event.nativeEvent.isComposing) return;
      const option = visible[active];
      if (option) pick(option);
    }
  }

  return (
    <Popover open={open} onOpenChange={openChange} modal>
      <PopoverTrigger asChild disabled={disabled}>
        <button type="button" role="combobox" data-slot="app-select" id={id} aria-expanded={open} aria-controls={listId} aria-haspopup="listbox"
          aria-label={aria['aria-label']} aria-invalid={aria['aria-invalid']} data-placeholder={selected ? undefined : ''}
          className={cn(triggerClass, triggerClassName)}>
          <span className="flex min-w-0 items-center gap-1.5 truncate">
            {selected ? <OptionLabel option={selected} /> : placeholder}
          </span>
          <ChevronDown className="text-muted-foreground" />
        </button>
      </PopoverTrigger>
      {/* Giữ kiểm tra "bắt buộc" của biểu mẫu như ô chọn thường. */}
      {required && (
        <input tabIndex={-1} aria-hidden required value={selected ? value : ''} onChange={() => {}}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-px opacity-0" />
      )}
      <PopoverContent align="start" collisionPadding={8} className="w-(--radix-popover-trigger-width) min-w-64 gap-2 p-2"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          // Trên điện thoại không bật bàn phím ngay, để thấy cả danh sách.
          if (!window.matchMedia('(pointer: coarse)').matches) searchRef.current?.focus();
        }}>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input ref={searchRef} type="text" value={query} maxLength={100} placeholder={searchPlaceholder}
            aria-label={searchPlaceholder} aria-controls={listId} aria-autocomplete="list"
            aria-activedescendant={visible[active] ? `${listId}-${active}` : undefined}
            onChange={(event) => { setQuery(event.target.value); setActive(nextEnabled(options.filter((o) => matchesSearch(o.label, event.target.value)), 0, 1)); }}
            onKeyDown={onKeyDown}
            className="h-10 w-full rounded-md border border-input bg-transparent pr-2.5 pl-8 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm" />
        </div>
        <div ref={listRef} id={listId} role="listbox" aria-label={aria['aria-label']}
          className="max-h-72 touch-pan-y overflow-y-auto overscroll-contain">
          {visible.length === 0 ? (
            <p className="px-2 py-6 text-center text-sm text-muted-foreground">Không tìm thấy</p>
          ) : visible.map((option, index) => (
            <div key={option.value} id={`${listId}-${index}`} role="option" data-index={index}
              aria-selected={option.value === value} aria-disabled={option.disabled || undefined}
              onPointerMove={() => !option.disabled && setActive(index)}
              onClick={() => pick(option)}
              className={cn(
                'relative flex w-full cursor-default items-center gap-1.5 rounded-md pr-8 pl-1.5 text-sm select-none',
                itemClass,
                index === active && 'bg-accent text-accent-foreground',
                option.disabled && 'pointer-events-none opacity-50',
              )}>
              <OptionLabel option={option} />
              {option.value === value && <Check className="absolute right-2 size-4" />}
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
