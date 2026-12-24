import {
  RENTAL_LABELS, rentalAllows, type AvailabilityProperty, type AvailabilityResponse, type AvailableRoom, type RentalMode,
} from '@mestay/shared';
import { formatDate, formatVND } from '@/lib/format';

/** Từ chừng này đêm thì hỏi thuê ngày hay thuê tháng. */
export const MONTHLY_FROM_NIGHTS = 28;
/** Booking ngày tối đa 365 đêm; dài hơn thì chỉ thuê tháng. */
export const MAX_DAILY_NIGHTS = 365;

/**
 * Bấm Đặt thì mở biểu mẫu nào, theo số đêm và hình thức phòng nhận (đã tính cài đặt của tòa).
 * null: phòng chỉ thuê ngày nhưng khoảng ngày dài hơn một booking ngày.
 */
export function bookingAction(mode: RentalMode, nights: number): 'daily' | 'monthly' | 'choice' | null {
  const daily = rentalAllows(mode, 'daily') && nights <= MAX_DAILY_NIGHTS;
  const monthly = rentalAllows(mode, 'monthly');
  if (daily && monthly) return nights >= MONTHLY_FROM_NIGHTS ? 'choice' : 'daily';
  return daily ? 'daily' : monthly ? 'monthly' : null;
}

/** Phòng chưa nhập sức chứa vẫn hiện để lễ tân tự cân nhắc. */
export const fitsGuests = (room: AvailableRoom, guests: number) => !guests || room.capacity == null || room.capacity >= guests;

/** Lọc phòng theo số khách; giữ tòa hết phòng phù hợp để hiện "Hết phòng". */
export function filterByGuests(properties: AvailabilityProperty[], guests: number) {
  return properties.map((p) => ({ ...p, rooms: p.rooms.filter((room) => fitsGuests(room, guests)) }));
}

function roomLine(room: AvailableRoom, nights: number) {
  const details = [
    room.rentalMode !== 'flexible' && RENTAL_LABELS[room.rentalMode].toLowerCase(),
    room.capacity != null && `${room.capacity} khách`,
    room.basePrice != null && `${formatVND(room.basePrice)}/đêm` + (nights > 1 ? ` (${formatVND(room.basePrice * nights)}/${nights} đêm)` : ''),
  ].filter(Boolean);
  return `• Phòng ${room.name}` + (details.length ? `: ${details.join(', ')}` : '');
}

/** Tin nhắn liệt kê phòng trống để gửi khách qua Zalo, WhatsApp… */
export function availabilityMessage(result: Pick<AvailabilityResponse, 'checkIn' | 'checkOut' | 'nights'>, properties: AvailabilityProperty[], guests: number) {
  const header = `Phòng trống ${formatDate(result.checkIn)} → ${formatDate(result.checkOut)} (${result.nights} đêm`
    + (guests ? `, ${guests} khách)` : ')');
  const groups = properties.filter((p) => p.rooms.length).map((p) =>
    [`${p.name}:`, ...p.rooms.map((room) => roomLine(room, result.nights))].join('\n'));
  return [header, ...groups].join('\n\n');
}
