import { parseMoneyInput } from '@mestay/shared';
import { forwardRef, type InputHTMLAttributes } from 'react';
import { formatNumber } from '@/lib/format';
import { Input } from './form';

/** Giá trị số của ô tiền (null nếu chưa nhập hoặc không hiểu). */
export const moneyValue = (text: string) => (text.trim() ? parseMoneyInput(text) : null);

/** Hiển thị số tiền trong ô nhập: 2500000 → "2.500.000". */
export const moneyText = (n: number | null | undefined) => (n ? formatNumber(n) : '');

/**
 * Ô nhập tiền cho phép gõ tắt: "2tr5", "850k", "1.500.000".
 * Rời ô thì tự đổi về dạng đầy đủ để nhân viên kiểm tra lại.
 */
export const MoneyInput = forwardRef<
  HTMLInputElement,
  Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
    value: string;
    onChange: (text: string) => void;
  }
>(({ value, onChange, onBlur, ...props }, ref) => (
  <Input
    ref={ref}
    inputMode="text"
    autoComplete="off"
    placeholder="VD: 2tr5, 850k"
    {...props}
    value={value}
    onChange={(e) => onChange(e.target.value)}
    onBlur={(e) => {
      const n = moneyValue(value);
      if (n !== null) onChange(moneyText(n) || '0');
      onBlur?.(e);
    }}
    aria-invalid={value.trim() !== '' && moneyValue(value) === null}
  />
));
MoneyInput.displayName = 'MoneyInput';
