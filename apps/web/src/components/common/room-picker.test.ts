import type { CalendarProperty } from '@mestay/shared';
import { expect, it } from 'vitest';
import { roomPickerOptions } from './room-picker';

const a: CalendarProperty = {
  id: 'a', name: 'Tòa A', readOnly: false, rooms: [{ id: 'a1', name: '101', floor: 1, rentalMode: 'flexible' }],
};
const b: CalendarProperty = {
  id: 'b', name: 'Tòa B', readOnly: false, rooms: [{ ...a.rooms[0]!, id: 'b1' }],
};
const viewOnly = { ...b, readOnly: true };

it('chỉ tự chọn khi có một tòa được vận hành có phòng', () => {
  expect(roomPickerOptions([a, b], '').property).toBeUndefined();
  const result = roomPickerOptions([a, viewOnly, { ...b, id: 'c', rooms: [] }], '', 'b');
  expect(result.available).toEqual([a]);
  expect(result.property).toBe(a);
  expect(result.roomProperty).toBeUndefined();
  expect(roomPickerOptions([viewOnly], '').property).toBeUndefined();
});

it('dùng tòa đang lọc khi tạo mới, ưu tiên phòng đã chọn kể cả trùng tên phòng ở tòa khác', () => {
  expect(roomPickerOptions([a, b], '', 'b').property).toBe(b);
  expect(roomPickerOptions([a, b], 'a1', 'b').property).toBe(a);
  const changed = roomPickerOptions([a, b], '', 'a');
  expect(changed.property?.rooms.map((room) => room.id)).toEqual(['a1']);
  expect(changed.roomProperty).toBeUndefined();
});

it('giữ thông tin phòng cũ chỉ xem hoặc đã ngừng mà không đưa vào danh sách đặt mới', () => {
  const current = { propertyId: 'b', propertyName: 'Tòa B', roomId: 'b1', roomName: '101' };
  const locked = roomPickerOptions([a, viewOnly], 'b1', 'a', current);
  expect(locked.property).toBe(viewOnly);
  expect(locked.available).toEqual([a]);
  const inactive = roomPickerOptions([a], 'b1', 'a', current);
  expect(inactive.inactive).toBe(current);
  expect(inactive.property).toBeUndefined();
  expect(roomPickerOptions([a], '', 'a', current).inactive).toBeUndefined();
  expect(roomPickerOptions([a], 'other', 'a', current).inactive).toBeUndefined();
});
