import type { PropertyFeature, RentalMode } from './constants';
import type { BulkRoomsInput } from './schemas';

export function roomSequence({ prefix, firstFloor, floors, roomsPerFloor }: BulkRoomsInput) {
  return Array.from({ length: floors * roomsPerFloor }, (_, index) => {
    const floor = firstFloor + Math.floor(index / roomsPerFloor);
    const suffix = String(index % roomsPerFloor + 1).padStart(2, '0');
    return { name: `${prefix}${floor}${suffix}`, floor };
  });
}

/**
 * Hình thức phòng nhận được sau khi tính cài đặt của tòa. Tòa chỉ bật một hình thức thì mọi phòng theo tòa;
 * tòa bật cả hai thì theo cài đặt riêng của phòng. Trigger `check_booking_room_exists` kiểm tra cùng quy tắc.
 * Thuê giờ luôn đi kèm thuê ngày nên không đổi kết quả: phòng nhận thuê ngày thì nhận cả thuê giờ.
 */
export function effectiveRentalMode(features: readonly PropertyFeature[], roomMode: RentalMode): RentalMode {
  const daily = features.includes('daily');
  const monthly = features.includes('monthly');
  if (daily && monthly) return roomMode;
  return monthly ? 'monthly' : 'daily';
}

/** Hình thức `mode` có nhận lượt thuê `stay` không. Thuê giờ dùng phòng nhận thuê ngày. */
export const rentalAllows = (mode: RentalMode, stay: PropertyFeature) =>
  mode === 'flexible' || mode === (stay === 'monthly' ? 'monthly' : 'daily');

/** Phòng có nhận lượt thuê `stay` không, tính cả việc tòa có bật thuê giờ. `mode` đã tính cài đặt của tòa. */
export const roomAccepts = (features: readonly PropertyFeature[], mode: RentalMode, stay: PropertyFeature) =>
  (stay !== 'hourly' || features.includes('hourly')) && rentalAllows(mode, stay);
