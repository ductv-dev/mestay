import { DEFAULT_TIMEZONE } from './constants';

/** Mọi ngày trong hệ thống là chuỗi 'YYYY-MM-DD' (ngày lưu trú, không có giờ). */
export const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const DAY_MS = 86_400_000;

function toUtc(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
}

function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  return fromUtc(toUtc(value)) === value;
}

export function addDays(iso: string, days: number): string {
  return fromUtc(toUtc(iso) + days * DAY_MS);
}

/** Số ngày từ `from` đến `to` (to - from). Với check-in/check-out chính là số đêm. */
export function diffDays(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}

/** Danh sách ngày từ `from` đến `to`, tính cả hai đầu. */
export function eachDay(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Ngày hôm nay theo giờ Việt Nam. */
export function todayIso(timeZone: string = DEFAULT_TIMEZONE, now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function startOfMonth(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

export function endOfMonth(iso: string): string {
  const [y, m] = iso.split('-').map(Number) as [number, number];
  return fromUtc(Date.UTC(y, m, 0));
}

/** Hai khoảng [aStart, aEnd) và [bStart, bEnd) có giao nhau không. */
export function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart < bEnd && bStart < aEnd;
}

// ---------- Giờ địa phương (lượt thuê giờ) ----------

/**
 * Giờ địa phương của tòa dạng 'YYYY-MM-DDTHH:mm' (giờ Việt Nam, không kèm múi giờ), dùng cho lượt thuê giờ.
 * Giống ngày lưu trú: không đổi qua Date để tránh lệch múi giờ.
 */
export const LOCAL_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/;

export function isValidLocalDateTime(value: string): boolean {
  return LOCAL_DATETIME_RE.test(value) && isValidIsoDate(value.slice(0, 10));
}

function localToMs(value: string): number {
  const [h, m] = value.slice(11, 16).split(':').map(Number) as [number, number];
  return toUtc(value.slice(0, 10)) + (h * 60 + m) * 60_000;
}

/** Cộng số phút vào giờ địa phương. */
export function addMinutes(value: string, minutes: number): string {
  return new Date(localToMs(value) + minutes * 60_000).toISOString().slice(0, 16);
}

/** Số phút từ `from` đến `to`. */
export function diffMinutes(from: string, to: string): number {
  return Math.round((localToMs(to) - localToMs(from)) / 60_000);
}

/** Bây giờ theo giờ Việt Nam, dạng 'YYYY-MM-DDTHH:mm'. */
export function nowLocal(timeZone: string = DEFAULT_TIMEZONE, now: Date = new Date()): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** Phút trong ngày của giờ 'HH:mm'. */
export function minutesOfDay(time: string): number {
  const [h, m] = time.slice(0, 5).split(':').map(Number) as [number, number];
  return h * 60 + m;
}
