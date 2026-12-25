import { diffDays, lastBillingDay } from '@mestay/shared';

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

export function formatBillingPeriod(start: string, end: string) {
  return `${formatDate(start)} – ${formatDate(lastBillingDay(end))}`;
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

/** Giờ của 'YYYY-MM-DDTHH:mm' (giờ địa phương của tòa). */
export const formatTime = (local: string) => local.slice(11, 16);

/**
 * Khung giờ của lượt thuê giờ: "14:00–17:00", "21:00–12:00 hôm sau".
 * `withDate` thêm ngày nhận phía trước: "14:00–17:00 · 24/01".
 */
export function formatTimeRange(start: string, end: string, withDate = false): string {
  const days = diffDays(start.slice(0, 10), end.slice(0, 10));
  const range = `${formatTime(start)}–${formatTime(end)}${days === 1 ? ' hôm sau' : days > 1 ? ` (${formatShortDate(end.slice(0, 10))})` : ''}`;
  return withDate ? `${range} · ${formatShortDate(start.slice(0, 10))}` : range;
}
