import { addDays, eachDay, type CalendarBooking } from '@mestay/shared';

export function calendarRange(from: string, days: number) {
  const to = addDays(from, days - 1);
  // API loại booking trả phòng ngày đầu. Lấy thêm một ngày để vẽ nửa ô trả phòng.
  return { dates: eachDay(from, to), queryFrom: addDays(from, -1), to };
}

type Stay = Pick<CalendarBooking, 'kind' | 'checkIn' | 'checkOut'>;

/** Tính theo đêm, dù thanh trên lịch vẫn vẽ nửa ô vào ngày trả phòng. */
export function dailyOccupancy(dates: string[], roomIds: string[], byRoom: ReadonlyMap<string, Stay[]>) {
  const total = roomIds.length;
  return dates.map((date) => {
    let occupied = 0;
    for (const id of roomIds) {
      if (byRoom.get(id)?.some((stay) => stay.kind !== 'block' && stay.checkIn <= date && date < stay.checkOut)) {
        occupied++;
      }
    }
    return { date, occupied, total, rate: total ? occupied / total : 0 };
  });
}

/** Phân màu theo ngày trên lịch. Giữ nổi bật khách trả phòng hôm nay đến hết ngày. */
export function bookingPhase(booking: Stay, today: string) {
  if (booking.kind === 'block') return 'block';
  if (booking.checkOut < today) return 'past';
  return booking.checkIn > today ? 'upcoming' : 'current';
}
