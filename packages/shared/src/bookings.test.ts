import { expect, it } from 'vitest';
import { bookingInputSchema, bookingUpdateSchema } from './schemas';

const requestId = 'b79a7712-06ff-4a3a-8fa3-5e7e42ce9616';

it.each([
  [bookingInputSchema, {
    roomId: '34efd485-d4f5-485a-ad9e-602730563458',
    checkIn: '2026-12-18', checkOut: '2026-12-19', kind: 'block',
  }],
  [bookingUpdateSchema, { version: 1, notes: 'Ghi chú' }],
] as const)('chấp nhận mã lần lưu dạng UUID và tương thích với ứng dụng cũ', (schema, body) => {
  expect(schema.safeParse(body).success).toBe(true);
  expect(schema.parse({ ...body, requestId }).requestId).toBe(requestId);
  expect(schema.safeParse({ ...body, requestId: 'invalid' }).success).toBe(false);
});
