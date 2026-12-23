import type { AvailabilityProperty, AvailableRoom } from '@mestay/shared';
import { expect, it } from 'vitest';
import { availabilityMessage, filterByGuests } from './availability';
import { formatVND as vnd } from './format';

const room = (name: string, capacity: number | null, basePrice: number | null): AvailableRoom =>
  ({ id: name, name, floor: 1, capacity, basePrice, rentalMode: 'flexible' });
const properties: AvailabilityProperty[] = [
  { id: 'a', name: 'NM Home An Thượng', readOnly: false, roomCount: 3, rooms: [room('101', 2, 500_000), room('102', 4, null), room('103', null, 450_000)] },
  { id: 'b', name: 'NM Home Mỹ Khê', readOnly: false, roomCount: 1, rooms: [room('201', 2, 600_000)] },
];

it('lọc theo số khách, giữ phòng chưa nhập sức chứa', () => {
  expect(filterByGuests(properties, 3).map((p) => p.rooms.map((r) => r.name))).toEqual([['102', '103'], []]);
  expect(filterByGuests(properties, 0).flatMap((p) => p.rooms).length).toBe(4);
});

it('soạn tin nhắn phòng trống, bỏ tòa không còn phòng phù hợp', () => {
  const result = { checkIn: '2026-12-25', checkOut: '2026-12-28', nights: 3 };
  expect(availabilityMessage(result, filterByGuests(properties, 3), 3)).toBe([
    'Phòng trống 25/12/2026 → 28/12/2026 (3 đêm, 3 khách)',
    '',
    'NM Home An Thượng:',
    '• Phòng 102: 4 khách',
    `• Phòng 103: ${vnd(450_000)}/đêm (${vnd(1_350_000)}/3 đêm)`,
  ].join('\n'));
  expect(availabilityMessage({ ...result, checkOut: '2026-12-26', nights: 1 }, properties.slice(1), 0)).toBe(
    `Phòng trống 25/12/2026 → 26/12/2026 (1 đêm)\n\nNM Home Mỹ Khê:\n• Phòng 201: 2 khách, ${vnd(600_000)}/đêm`);
});
