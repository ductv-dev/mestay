import { effectiveRentalMode, type AvailabilityProperty, type PropertyFeature, type RentalMode } from '@mestay/shared';

export interface AvailabilityRow {
  propertyId: string;
  propertyName: string;
  roomId: string;
  roomName: string;
  floor: number | null;
  capacity: number | null;
  basePrice: number | null;
  /** Cài đặt riêng của phòng; kết quả trả về đã tính tính năng của tòa. */
  rentalMode: RentalMode;
  features: PropertyFeature[];
  /** Không có booking, hợp đồng thuê tháng hay khóa phòng nào giao với khoảng ngày. */
  free: boolean;
}

/** Gom phòng theo tòa, giữ thứ tự truy vấn; tòa hết phòng vẫn có mặt với danh sách rỗng. */
export function groupAvailability(rows: AvailabilityRow[], readOnly: Set<string>): AvailabilityProperty[] {
  const byProperty = new Map<string, AvailabilityProperty>();
  for (const row of rows) {
    let property = byProperty.get(row.propertyId);
    if (!property) {
      property = { id: row.propertyId, name: row.propertyName, readOnly: readOnly.has(row.propertyId), roomCount: 0, rooms: [] };
      byProperty.set(row.propertyId, property);
    }
    property.roomCount++;
    if (row.free) {
      property.rooms.push({
        id: row.roomId, name: row.roomName, floor: row.floor, capacity: row.capacity,
        basePrice: row.basePrice, rentalMode: effectiveRentalMode(row.features, row.rentalMode),
      });
    }
  }
  return [...byProperty.values()];
}
