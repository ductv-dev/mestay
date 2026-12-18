import { cloneElement, isValidElement, useId, type ReactNode } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Ô nhập có nhãn, lỗi và gợi ý. `htmlFor` trỏ tới id của ô nhập để bấm nhãn là vào ô. */
export function FormField({
  label,
  htmlFor,
  error,
  hint,
  children,
  className,
}: {
  label: string;
  htmlFor?: string;
  error?: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  // Tự gán id cho ô nhập để bấm vào nhãn là vào ô.
  const autoId = useId();
  let id = htmlFor;
  let control = children;
  if (!id && isValidElement<{ id?: string }>(children)) {
    id = children.props.id ?? autoId;
    if (!children.props.id) control = cloneElement(children, { id });
  }
  return (
    <Field data-invalid={error ? true : undefined} className={cn('gap-1.5', className)}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {control}
      {error ? <FieldError>{error}</FieldError> : hint ? <FieldDescription className="text-xs">{hint}</FieldDescription> : null}
    </Field>
  );
}

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

/** Giá trị số của ô tiền (null nếu để trống). */
export const moneyValue = (text: string): number | null => {
  const digits = text.replace(/\D/g, '');
  return digits ? Number(digits) : null;
};

/** Số tiền hiển thị trong ô nhập: 2500000 → "2.500.000". */
export const moneyText = (n: number | null | undefined) => (n ? formatNumber(n) : '');

/** Ô nhập tiền: chỉ nhận chữ số, tự thêm dấu chấm hàng nghìn khi gõ. */
export function MoneyInput({
  value,
  onChange,
  className,
  ...props
}: Omit<React.ComponentProps<'input'>, 'value' | 'onChange'> & {
  value: string;
  onChange: (text: string) => void;
}) {
  return (
    <div className={cn('relative', className)}>
      <Input
        inputMode="numeric"
        autoComplete="off"
        placeholder="0"
        {...props}
        className="pr-8 tabular-nums"
        value={value}
        onChange={(e) => onChange(moneyText(moneyValue(e.target.value)))}
      />
      <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">đ</span>
    </div>
  );
}
