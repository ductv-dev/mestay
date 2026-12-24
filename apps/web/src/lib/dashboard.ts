import { addDays, diffDays, eachDay, endOfMonth, startOfMonth, type RevenueReport } from '@mestay/shared';
import { formatDate } from './format';

/** Khoảng ngày [from, to], tính cả hai đầu, như báo cáo doanh thu. */
export interface DateRange {
  from: string;
  to: string;
}

export const QUICK_PERIODS = ['month', 'lastMonth', 'past7', 'past30', 'next30'] as const;
export type QuickPeriod = (typeof QUICK_PERIODS)[number];

export const QUICK_LABELS: Record<QuickPeriod, string> = {
  month: 'Tháng này',
  lastMonth: 'Tháng trước',
  past7: '7 ngày qua',
  past30: '30 ngày qua',
  next30: '30 ngày tới',
};

/** "Ngày qua" không tính hôm nay: đêm nay chưa kết thúc. */
export function quickRange(key: QuickPeriod, today: string): DateRange {
  switch (key) {
    case 'month':
      return { from: startOfMonth(today), to: endOfMonth(today) };
    case 'lastMonth': {
      const last = addDays(startOfMonth(today), -1);
      return { from: startOfMonth(last), to: last };
    }
    case 'past7':
      return { from: addDays(today, -7), to: addDays(today, -1) };
    case 'past30':
      return { from: addDays(today, -30), to: addDays(today, -1) };
    case 'next30':
      return { from: today, to: addDays(today, 29) };
  }
}

export const isWholeMonth = (range: DateRange) =>
  range.from === startOfMonth(range.from) && range.to === endOfMonth(range.from);

/** Kỳ so sánh: trọn tháng thì so với tháng liền trước, còn lại là cùng số ngày ngay trước kỳ. */
export function previousRange(range: DateRange): DateRange {
  if (isWholeMonth(range)) {
    const last = addDays(range.from, -1);
    return { from: startOfMonth(last), to: last };
  }
  const days = diffDays(range.from, range.to) + 1;
  return { from: addDays(range.from, -days), to: addDays(range.from, -1) };
}

/** "Tháng 12/2026", "01/12 – 07/12/2026" hoặc "28/12/2026 – 03/01/2027". */
export function rangeLabel(range: DateRange): string {
  if (isWholeMonth(range)) return `Tháng ${Number(range.from.slice(5, 7))}/${range.from.slice(0, 4)}`;
  if (range.from === range.to) return formatDate(range.from);
  const sameYear = range.from.slice(0, 4) === range.to.slice(0, 4);
  return `${sameYear ? formatDate(range.from).slice(0, 5) : formatDate(range.from)} – ${formatDate(range.to)}`;
}

/** Doanh thu từng ngày trong kỳ, kể cả ngày không có đêm nào bán (API bỏ qua các ngày đó). */
export function dailyRevenue(report: Pick<RevenueReport, 'days'>, range: DateRange) {
  const byDate = new Map(report.days.map((day) => [day.date, day]));
  return eachDay(range.from, range.to).map((date) => ({
    date,
    revenue: byDate.get(date)?.revenue ?? 0,
    roomNights: byDate.get(date)?.roomNights ?? 0,
  }));
}

/** Thay đổi tương đối so với kỳ trước; null khi kỳ trước bằng 0 (không so được). */
export function change(current: number, previous: number): number | null {
  if (!previous) return null;
  return (current - previous) / previous;
}

/** Số tiền ngắn cho trục biểu đồ: 0, 500k, 1,5tr, 12tr, 1,2 tỷ. */
export function compactVND(value: number): string {
  const short = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ','));
  if (value >= 1e9) return `${short(Math.round(value / 1e8) / 10)} tỷ`;
  if (value >= 1e6) return `${short(Math.round(value / 1e5) / 10)}tr`;
  if (value >= 1e3) return `${Math.round(value / 1e3)}k`;
  return String(Math.round(value));
}

/** Mốc chia trục tròn số, từ 0 đến ít nhất `max`. */
export function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0];
  const raw = max / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw)!;
  const ticks: number[] = [];
  for (let value = 0; value < max + step / 2; value += step) ticks.push(value);
  if (ticks.at(-1)! < max) ticks.push(ticks.at(-1)! + step);
  return ticks;
}
