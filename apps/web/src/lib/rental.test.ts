import type { CalendarProperty } from '@mestay/shared';
import { expect, it } from 'vitest';
import { anyFeature, featuresOf, rentalsOf, roomsFor } from './rental';

const property: CalendarProperty = {
  id: 'a', name: 'Tòa A', readOnly: false, rooms: [
    { id: 'a1', name: '101', floor: 1, rentalMode: 'flexible' },
    { id: 'a2', name: '102', floor: 1, rentalMode: 'daily' },
    { id: 'a3', name: '103', floor: 1, rentalMode: 'monthly' },
  ],
};

it('coi tòa từ API cũ là bật cả thuê ngày và thuê tháng', () => {
  expect(featuresOf({})).toEqual(['daily', 'monthly']);
  expect(anyFeature(undefined, 'monthly')).toBe(true);
  expect(anyFeature([], 'monthly')).toBe(true);
  expect(anyFeature([{ features: ['daily'] }], 'monthly')).toBe(false);
  expect(anyFeature([{ features: ['daily'] }, {}], 'monthly')).toBe(true);
});

it('lọc phòng theo hình thức thuê, giữ phòng của lượt đang sửa', () => {
  expect(roomsFor([property], 'daily')[0]!.rooms.map((room) => room.id)).toEqual(['a1', 'a2']);
  expect(roomsFor([property], 'monthly')[0]!.rooms.map((room) => room.id)).toEqual(['a1', 'a3']);
  expect(roomsFor([property], 'monthly', 'a2')[0]!.rooms.map((room) => room.id)).toEqual(['a1', 'a2', 'a3']);
});

it('gộp hình thức của nhiều phòng', () => {
  expect(rentalsOf(['daily'])).toEqual({ daily: true, monthly: false });
  expect(rentalsOf(['daily', 'monthly'])).toEqual({ daily: true, monthly: true });
  expect(rentalsOf([])).toEqual({ daily: true, monthly: true });
});
