const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 });
const number = new Intl.NumberFormat('vi-VN');

export const formatVND = (value: number) => vnd.format(value);
export const formatNumber = (value: number) => number.format(value);
export const formatPercent = (value: number) => `${(value * 100).toFixed(1).replace('.', ',')}%`;

/** 'YYYY-MM-DD' → 'dd/MM/yyyy' */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

/** 'YYYY-MM-DD' → 'dd/MM' */
export function formatShortDate(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

const WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
export function weekday(iso: string): string {
  return WEEKDAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()]!;
}
export function isWeekend(iso: string): boolean {
  const d = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return d === 0 || d === 6;
}

export function formatDateTime(value: string | null): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(value));
}

/** Chuỗi nhập tiền "1.500.000" → 1500000 (chỉ lấy chữ số). Ô tiền có viết tắt dùng MoneyInput. */
export function parseMoney(input: string): number {
  const digits = input.replace(/[^\d]/g, '');
  return digits ? Number(digits) : 0;
}

/** Số tiền gọn: 2.500.000 → "2,5tr", 850.000 → "850k". */
export function formatMoneyShort(value: number): string {
  if (value >= 1_000_000) return `${String(Math.round(value / 100_000) / 10).replace('.', ',')}tr`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}k`;
  return String(value);
}
