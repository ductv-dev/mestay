import { describe, expect, it } from 'vitest';
import { groupAvailability, type AvailabilityRow } from './availability';

const row = (propertyId: string, roomName: string, free: boolean): AvailabilityRow => ({
  propertyId, propertyName: `Tòa ${propertyId}`, roomId: `${propertyId}-${roomName}`, roomName,
  floor: 1, capacity: 2, basePrice: 500_000, rentalMode: 'flexible', features: ['daily', 'monthly'], free,
});

describe('Tìm phòng trống', () => {
  it('gom phòng trống theo tòa, giữ tòa hết phòng và quyền chỉ xem', () => {
    const result = groupAvailability(
      [row('a', '101', true), row('a', '102', false), row('a', '103', true), row('b', '201', false)],
      new Set(['b']),
    );
    expect(result.map((p) => [p.id, p.roomCount, p.rooms.map((r) => r.name), p.readOnly])).toEqual([
      ['a', 3, ['101', '103'], false],
      ['b', 1, [], true],
    ]);
    expect(result[0]?.rooms[0]).toEqual({ id: 'a-101', name: '101', floor: 1, capacity: 2, basePrice: 500_000, rentalMode: 'flexible' });
  });

  it('trả hình thức phòng nhận được theo cài đặt của tòa', () => {
    const rooms = groupAvailability([
      { ...row('a', '101', true), rentalMode: 'daily' },
      { ...row('b', '201', true), rentalMode: 'daily', features: ['monthly'] },
      { ...row('c', '301', true), features: ['daily'] },
    ], new Set()).map((p) => p.rooms[0]?.rentalMode);
    expect(rooms).toEqual(['daily', 'monthly', 'daily']);
  });
});
