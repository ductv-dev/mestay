import type { CalendarProperty } from '@mestay/shared';
import { expect, it } from 'vitest';
import { anyFeature, featuresOf, rentalsOf, roomRentals, roomsFor } from './rental';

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
  const room = (mode: 'daily' | 'monthly' | 'flexible', features: ('daily' | 'monthly' | 'hourly')[] = ['daily', 'monthly']) => ({ mode, features });
  expect(rentalsOf([room('daily')])).toEqual({ daily: true, monthly: false, hourly: false });
  expect(rentalsOf([room('daily'), room('monthly')])).toEqual({ daily: true, monthly: true, hourly: false });
  expect(rentalsOf([])).toEqual({ daily: true, monthly: true, hourly: false });
  expect(rentalsOf([room('daily', ['daily', 'hourly'])])).toEqual({ daily: true, monthly: false, hourly: true });
  expect(rentalsOf([room('monthly', ['daily', 'monthly', 'hourly'])])).toEqual({ daily: false, monthly: true, hourly: false });
});

it('thuê giờ chỉ dùng phòng nhận thuê ngày của tòa bật thuê giờ', () => {
  const hourly = { ...property, features: ['daily', 'monthly', 'hourly'] as const };
  expect(roomsFor([property], 'hourly')[0]!.rooms).toEqual([]);
  expect(roomsFor([{ ...hourly, features: [...hourly.features] }], 'hourly')[0]!.rooms.map((r) => r.id)).toEqual(['a1', 'a2']);
  expect(roomRentals([property]).map((r) => r.features)).toEqual([['daily', 'monthly'], ['daily', 'monthly'], ['daily', 'monthly']]);
});
