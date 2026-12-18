import { addDays, eachDay, type CalendarBooking } from '@mestay/shared';

export function calendarRange(from: string, days: number) {
  const to = addDays(from, days - 1);
  // API loại booking trả phòng ngày đầu. Lấy thêm một ngày để vẽ nửa ô trả phòng.
  return { dates: eachDay(from, to), queryFrom: addDays(from, -1), to };
}

/** Phân màu theo ngày trên lịch. Giữ nổi bật khách trả phòng hôm nay đến hết ngày. */
export function bookingPhase(booking: Pick<CalendarBooking, 'kind' | 'checkIn' | 'checkOut'>, today: string) {
  if (booking.kind === 'block') return 'block';
  if (booking.checkOut < today) return 'past';
  return booking.checkIn > today ? 'upcoming' : 'current';
}
