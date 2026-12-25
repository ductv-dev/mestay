import {
  addDays, diffDays, eachDay, lastBillingDay, paymentTone, PAYMENT_NOTICE_DAYS, STAY_NOTICE_DAYS, type CalendarBooking,
} from '@mestay/shared';
import { formatShortDate } from './format';

export function calendarRange(from: string, days: number) {
  const to = addDays(from, days - 1);
  // API loại booking trả phòng ngày đầu. Lấy thêm một ngày để vẽ nửa ô trả phòng.
  return { dates: eachDay(from, to), queryFrom: addDays(from, -1), to };
}

type Stay = Pick<CalendarBooking, 'kind' | 'checkIn' | 'checkOut' | 'hourly'>;

/** Tính theo đêm, dù thanh trên lịch vẫn vẽ nửa ô vào ngày trả phòng. Lượt thuê giờ không tính đêm. */
export function dailyOccupancy(dates: string[], roomIds: string[], byRoom: ReadonlyMap<string, Stay[]>) {
  const total = roomIds.length;
  return dates.map((date) => {
    // `free`: phòng không có khách cũng không bị khóa, nhận khách được đêm đó.
    let occupied = 0;
    let free = 0;
    for (const id of roomIds) {
      const stays = byRoom.get(id)?.filter((stay) => !stay.hourly && stay.checkIn <= date && date < stay.checkOut) ?? [];
      if (stays.some((stay) => stay.kind !== 'block')) occupied++;
      if (!stays.length) free++;
    }
    return { date, occupied, free, total, rate: total ? occupied / total : 0 };
  });
}

/** Phân màu theo ngày trên lịch. Giữ nổi bật khách trả phòng hôm nay đến hết ngày. */
export function bookingPhase(booking: Stay, today: string) {
  if (booking.kind === 'block') return 'block';
  // Lượt thuê giờ có ngày đi = hôm sau: đã qua khi ngày trả phòng thực đã qua.
  if (booking.hourly && booking.hourly.end.slice(0, 10) < today) return 'past';
  if (booking.checkOut < today) return 'past';
  return booking.checkIn > today ? 'upcoming' : 'current';
}

export interface LeaseNotice {
  tone: 'expiring' | 'due' | 'late' | 'overdue';
  text: string;
  short: string;
}

/** Tính theo hôm nay ở Việt Nam, không phụ thuộc ngày đầu đang xem trên lịch. */
export function leaseNotice(booking: Stay & Pick<CalendarBooking, 'leaseReminder'>, today: string): LeaseNotice | null {
  if (booking.kind !== 'monthly' || booking.checkOut < today) return null;
  const lastDay = lastBillingDay(booking.checkOut);
  const left = diffDays(today, lastDay);
  const expiry = left >= 0 && left <= STAY_NOTICE_DAYS
    ? { text: left ? `Hết hạn ${formatShortDate(lastDay)}` : 'Hết hạn hôm nay', short: left ? `Còn ${left} ngày` : 'Hết hôm nay' }
    : null;
  const period = booking.leaseReminder;
  if (!period || period.date > addDays(today, PAYMENT_NOTICE_DAYS)) {
    return expiry && { tone: 'expiring', ...expiry };
  }

  const late = diffDays(period.date, today);
  if (late > 0) {
    const action = {
      billing: `Trễ chốt kỳ ${late} ngày`,
      confirmation: `Chờ xác nhận · Trễ ${late} ngày`,
      payment: `Chậm trả ${late} ngày`,
    }[period.stage];
    return {
      tone: paymentTone(period.date, today) === 'red' ? 'overdue' : 'late',
      text: expiry ? `${action} · ${expiry.text}` : action,
      short: `Trễ ${late} ngày`,
    };
  }

  const task = { billing: 'Chốt kỳ', confirmation: 'Chờ xác nhận', payment: 'Thu tiền' }[period.stage];
  const action = `${task} ${late === 0 ? 'hôm nay' : formatShortDate(period.date)}`;
  // Nếu còn vài ngày mới đến kỳ, giữ màu nhắc gia hạn và ghi cả hai mốc.
  return {
    tone: expiry && late < 0 ? 'expiring' : 'due',
    text: expiry ? `${period.date === lastDay ? task : action} · ${expiry.text}` : action,
    short: expiry && late < 0 ? expiry.short : task,
  };
}
