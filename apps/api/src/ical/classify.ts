import type { BookingKind, Channel } from '@mestay/shared';

/**
 * Đoán sự kiện iCal là khách đặt thật hay chỉ là ngày bị chặn.
 *
 * - Airbnb: khách đặt có SUMMARY "Reserved", ngày chặn là "Airbnb (Not available)".
 * - Booking.com / Agoda: thường mọi sự kiện đều ghi "CLOSED - Not available", không phân biệt được,
 *   nên coi là đặt phòng thật để không bỏ sót trùng lịch.
 *
 * Kết quả dùng để quyết định khi trùng lịch: "block" trùng với booking sẵn có thì bỏ qua
 * (thường là chính booking của mình bị OTA phản hồi lại), "reservation" thì báo động.
 * Cần kiểm tra lại với lịch thật của từng kênh rồi tinh chỉnh tại đây.
 */
export function classifyEvent(channel: Channel, summary: string | null): BookingKind {
  const s = (summary ?? '').toLowerCase();
  if (channel === 'airbnb') {
    if (s.includes('reserved')) return 'reservation';
    if (s.includes('not available') || s.includes('blocked')) return 'block';
    return 'reservation';
  }
  return 'reservation';
}
