import { describe, expect, it } from 'vitest';
import { propertyRevenue, propertyToday } from './reports.service';

const rooms = [
  { id: 'a', name: 'Tòa A', rooms: 4 },
  { id: 'b', name: 'Tòa B', rooms: 2 },
  { id: 'c', name: 'Tòa C', rooms: 0 },
];

describe('Báo cáo theo tòa', () => {
  it('tính công suất, giá trung bình và thêm tòa chưa có doanh thu', () => {
    const rows = propertyRevenue(
      [
        { key: 'a', label: 'Tòa A', revenue: 6_000_000, roomNights: 12 },
        // Tòa đã tạm dừng nhưng còn doanh thu trong kỳ: không có đêm phòng để bán.
        { key: 'old', label: 'Tòa cũ', revenue: 900_000, roomNights: 3 },
      ],
      rooms,
      30,
    );
    expect(rows.map((r) => r.key)).toEqual(['a', 'old', 'b', 'c']);
    expect(rows[0]).toMatchObject({ roomNightsAvailable: 120, occupancy: 0.1, adr: 500_000 });
    expect(rows[1]).toMatchObject({ roomNightsAvailable: 0, occupancy: 0, adr: 300_000 });
    expect(rows[2]).toMatchObject({ label: 'Tòa B', revenue: 0, roomNights: 0, roomNightsAvailable: 60, occupancy: 0, adr: 0 });
    expect(rows[3]).toMatchObject({ roomNightsAvailable: 0, occupancy: 0 });
  });

  it('giá trung bình mỗi đêm bỏ doanh thu thuê giờ (lượt giờ không tính đêm phòng)', () => {
    const [row] = propertyRevenue([{ key: 'a', label: 'Tòa A', revenue: 2_600_000, roomNights: 4, hourlyRevenue: 600_000 }], rooms, 1);
    expect(row).toMatchObject({ roomNightsAvailable: 4, occupancy: 1, adr: 500_000 });
  });

  it('đếm khách đến, khách đi, phòng có khách và hợp đồng tới hạn từng tòa', () => {
    const date = '2026-12-24';
    const stay = (propertyId: string, checkIn: string, active = true) =>
      ({ propertyId, checkIn, propertyActive: true, roomActive: active });
    const result = propertyToday(rooms, {
      date,
      arrivals: [{ propertyId: 'a' }, { propertyId: 'a' }, { propertyId: 'b' }],
      departures: [{ propertyId: 'b' }],
      stays: [
        stay('a', '2026-12-20'),
        stay('a', date),
        stay('a', '2026-12-26'), // chưa đến
        stay('b', '2026-12-01', false), // phòng đã tạm dừng
      ],
      due: [
        { propertyId: 'b', bookingId: 'l1', date: '2026-11-24' },
        { propertyId: 'b', bookingId: 'l1', date: date }, // cùng hợp đồng, kỳ sau
        { propertyId: 'b', bookingId: 'l2', date: '2026-12-27' }, // chưa tới hạn
      ],
    });
    expect(result).toEqual([
      { propertyId: 'a', propertyName: 'Tòa A', activeRoomCount: 4, inHouseCount: 2, arrivals: 2, departures: 0, leasesDue: 0 },
      { propertyId: 'b', propertyName: 'Tòa B', activeRoomCount: 2, inHouseCount: 0, arrivals: 1, departures: 1, leasesDue: 1 },
      { propertyId: 'c', propertyName: 'Tòa C', activeRoomCount: 0, inHouseCount: 0, arrivals: 0, departures: 0, leasesDue: 0 },
    ]);
  });
});
