import { bookingUpdateSchema, propertyUpdateSchema, roomUpdateSchema, userUpdateSchema } from '@mestay/shared';
import { expect, it } from 'vitest';
import { formSnapshot } from './form-changes';

it('bỏ qua khoảng trắng và chữ hoa thường được chuẩn hóa khi sửa booking', () => {
  const booking = { version: 3, guestName: 'An', externalRef: 'ABC', guestEmail: 'an@example.org' };
  const snapshot = formSnapshot(bookingUpdateSchema, booking);
  expect(formSnapshot(bookingUpdateSchema, {
    ...booking, guestName: ' An ', externalRef: 'abc', guestEmail: 'AN@example.org',
  })).toBe(snapshot);
  expect(formSnapshot(bookingUpdateSchema, { ...booking, totalAmount: 200000 })).not.toBe(snapshot);
});

it('phân biệt quyền từng tòa nhưng bỏ qua thứ tự chọn', () => {
  const a = 'a1d5f104-9b64-4c68-b6e5-000000000001';
  const b = 'a1d5f104-9b64-4c68-b6e5-000000000002';
  const user = { fullName: 'An', email: 'an@example.org', role: 'staff', propertyIds: [a, b], viewPropertyIds: [] };
  const snapshot = formSnapshot(userUpdateSchema, user);
  expect(formSnapshot(userUpdateSchema, { ...user, propertyIds: [b, a] })).toBe(snapshot);
  expect(formSnapshot(userUpdateSchema, { ...user, propertyIds: [a], viewPropertyIds: [b] })).not.toBe(snapshot);
  expect(formSnapshot(userUpdateSchema, { ...user, role: 'manager' })).not.toBe(snapshot);
});

it.each([propertyUpdateSchema, roomUpdateSchema])('nhận ra thay đổi và hoàn tác thông tin thêm', (schema) => {
  const initial = { name: 'A', extraInfo: [{ label: 'Bếp', value: 'Có' }] };
  const snapshot = formSnapshot(schema, initial);
  expect(formSnapshot(schema, { ...initial, extraInfo: [] })).not.toBe(snapshot);
  expect(formSnapshot(schema, { ...initial, extraInfo: [{ label: 'Bếp', value: ' Có ' }] })).toBe(snapshot);
});

it('không coi hai giá trị nhập chưa hợp lệ là giống nhau', () => {
  expect(formSnapshot(roomUpdateSchema, { capacity: -1 })).not.toBe(formSnapshot(roomUpdateSchema, { capacity: -2 }));
});
