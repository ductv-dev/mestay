import { addDays, addMinutes, diffMinutes, minutesOfDay } from './dates';
import type { HourlyCombo } from './schemas';

/**
 * Giờ trả của combo khi nhận phòng lúc `start` (giờ địa phương), cộng thêm `extraHours` giờ ở thêm.
 * Combo theo số giờ tính từ giờ nhận; combo giờ trả cố định lấy lần gần nhất của giờ đó sau giờ nhận
 * (ví dụ qua đêm nhận 21:00, trả 12:00 hôm sau).
 */
export function comboEnd(start: string, combo: Pick<HourlyCombo, 'minutes' | 'endTime'>, extraHours = 0): string {
  const extra = extraHours * 60;
  if (combo.minutes !== null) return addMinutes(start, combo.minutes + extra);
  const sameDay = `${start.slice(0, 10)}T${combo.endTime}`;
  const end = sameDay > start ? sameDay : `${addDays(start.slice(0, 10), 1)}T${combo.endTime}`;
  return addMinutes(end, extra);
}

/** Giá combo cộng phụ thu giờ ở thêm. */
export function comboPrice(combo: Pick<HourlyCombo, 'price' | 'extraHourPrice'>, extraHours = 0): number {
  return combo.price + extraHours * (combo.extraHourPrice ?? 0);
}

/** Giờ nhận `time` ('HH:mm') có nằm trong khung nhận của combo không. Khung có thể qua nửa đêm (20:00–02:00). */
export function comboStartAllowed(combo: Pick<HourlyCombo, 'startFrom' | 'startTo'>, time: string): boolean {
  if (combo.startFrom === null || combo.startTo === null) return true;
  const at = minutesOfDay(time);
  const from = minutesOfDay(combo.startFrom);
  const to = minutesOfDay(combo.startTo);
  return from <= to ? at >= from && at <= to : at >= from || at <= to;
}

/** "3 giờ", "1 giờ 30 phút", "45 phút". */
export function durationText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h && `${h} giờ`, m && `${m} phút`].filter(Boolean).join(' ') || '0 phút';
}

/**
 * Các đêm bán theo ngày mà một khoảng giờ [start, until) chạm vào. Đêm `n` của khách theo ngày
 * chiếm từ n + giờ nhận đến n+1 + giờ trả (giờ trả không muộn hơn giờ nhận, như trigger trong database).
 * Dùng để khóa lịch OTA cho lượt thuê giờ: combo 9:00–12:00 chạm đêm hôm trước (khách đêm trả 12:00).
 */
export function nightsTouched(start: string, until: string, checkInTime: string, checkOutTime: string): string[] {
  const checkOut = Math.min(minutesOfDay(checkOutTime), minutesOfDay(checkInTime));
  const nights: string[] = [];
  for (let night = addDays(start.slice(0, 10), -1); night <= until.slice(0, 10); night = addDays(night, 1)) {
    const from = `${night}T${checkInTime.slice(0, 5)}`;
    const to = addMinutes(`${addDays(night, 1)}T00:00`, checkOut);
    if (from < until && start < to) nights.push(night);
  }
  return nights;
}

/** Số phút của lượt thuê giờ. */
export const hourlyMinutes = (stay: { start: string; end: string }) => diffMinutes(stay.start, stay.end);
