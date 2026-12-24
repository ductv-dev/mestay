import type { AvailabilityProperty, AvailableRoom } from '@mestay/shared';
import { expect, it } from 'vitest';
import { availabilityMessage, bookingAction, filterByGuests } from './availability';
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

it('mở biểu mẫu theo số đêm và hình thức phòng nhận', () => {
  expect(bookingAction('flexible', 3)).toBe('daily');
  expect(bookingAction('flexible', 28)).toBe('choice');
  expect(bookingAction('flexible', 400)).toBe('monthly');
  expect(bookingAction('monthly', 3)).toBe('monthly');
  expect(bookingAction('daily', 40)).toBe('daily');
  expect(bookingAction('daily', 400)).toBeNull();
});

it('ghi rõ phòng chỉ nhận một hình thức trong tin nhắn gửi khách', () => {
  const result = { checkIn: '2026-12-25', checkOut: '2027-01-25', nights: 31 };
  const monthly = [{ ...properties[1]!, rooms: [{ ...room('201', 2, null), rentalMode: 'monthly' as const }] }];
  expect(availabilityMessage(result, monthly, 0)).toContain('• Phòng 201: chỉ thuê tháng, 2 khách');
});
