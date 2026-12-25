import { roomAccepts, type CalendarProperty, type PropertyFeature, type RentalMode } from '@mestay/shared';

/** API cũ chưa có tính năng theo tòa: coi như bật thuê ngày và thuê tháng như trước (chưa có thuê giờ). */
const LEGACY_FEATURES: readonly PropertyFeature[] = ['daily', 'monthly'];

/** Tính năng của tòa. API cũ chưa trả trường này thì coi như bật cả thuê ngày và thuê tháng như trước. */
export function featuresOf(property: { features?: readonly PropertyFeature[] } | undefined): readonly PropertyFeature[] {
  return property?.features ?? LEGACY_FEATURES;
}

/** Có tòa nào bật tính năng này không. Chưa tải xong hoặc chưa có tòa thì coi như có, để không ẩn menu nhầm. */
export function anyFeature(properties: { features?: readonly PropertyFeature[] }[] | undefined, feature: PropertyFeature) {
  return !properties?.length || properties.some((property) => featuresOf(property).includes(feature));
}

/**
 * Chỉ giữ phòng nhận lượt thuê `stay`. `rentalMode` của lịch đã tính cài đặt của tòa.
 * `keepRoomId` là phòng hiện tại của lượt đang sửa: lượt đã có vẫn sửa được dù phòng đã đổi hình thức.
 */
export function roomsFor(properties: CalendarProperty[], stay: PropertyFeature, keepRoomId?: string): CalendarProperty[] {
  return properties.map((property) => ({
    ...property,
    rooms: property.rooms.filter((room) =>
      room.id === keepRoomId || roomAccepts(featuresOf(property), room.rentalMode, stay)),
  }));
}

/**
 * Hình thức nhận được của một nhóm phòng (ví dụ cả tòa đang lọc): có phòng nào nhận thuê ngày, thuê tháng, thuê giờ.
 * Mỗi phòng đi kèm tính năng của tòa chứa nó.
 */
export function rentalsOf(rooms: { mode: RentalMode; features: readonly PropertyFeature[] }[]) {
  const any = (stay: PropertyFeature) => rooms.some((room) => roomAccepts(room.features, room.mode, stay));
  return { daily: !rooms.length || any('daily'), monthly: !rooms.length || any('monthly'), hourly: any('hourly') };
}

/** Phòng của các tòa kèm tính năng tòa, để tính `rentalsOf`. */
export const roomRentals = (properties: CalendarProperty[]) =>
  properties.flatMap((property) => property.rooms.map((room) => ({ mode: room.rentalMode, features: featuresOf(property) })));
