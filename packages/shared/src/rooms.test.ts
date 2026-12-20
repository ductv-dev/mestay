import { describe, expect, it } from 'vitest';
import { roomSequence } from './rooms';
import { bulkRoomsSchema, roomInputSchema, roomUpdateSchema } from './schemas';

const propertyId = '677b4c8d-d97c-4a74-8162-9967cd1cef97';
const request = { propertyId, prefix: 'P', firstFloor: 1, floors: 10, roomsPerFloor: 5 };

describe('Tạo phòng', () => {
  it('ghép tiền tố, số tầng và số thứ tự hai chữ số qua tầng 10', () => {
    const rooms = roomSequence(request);
    expect(rooms).toHaveLength(50);
    expect(rooms.slice(0, 6).map((room) => room.name)).toEqual(['P101', 'P102', 'P103', 'P104', 'P105', 'P201']);
    expect(rooms[40]).toEqual({ name: 'P901', floor: 9 });
    expect(rooms[45]).toEqual({ name: 'P1001', floor: 10 });
    expect(rooms.at(-1)).toEqual({ name: 'P1005', floor: 10 });
    const upper = roomSequence({ ...request, firstFloor: 99, floors: 1, roomsPerFloor: 99 });
    expect(upper[0]?.name).toBe('P9901');
    expect(upper.at(-1)?.name).toBe('P9999');
  });

  it('kiểm tra giới hạn tầng, độ dài tên và số phòng', () => {
    for (const patch of [{ firstFloor: 91 }, { floors: 0 }, { roomsPerFloor: 100 }, { roomsPerFloor: 1.5 }, { prefix: 'P'.repeat(37) }]) {
      expect(bulkRoomsSchema.safeParse({ ...request, ...patch }).success).toBe(false);
    }
    const input = bulkRoomsSchema.parse({ ...request, prefix: '  ', firstFloor: 90 });
    expect(roomSequence(input).at(-1)?.name).toBe('9905');
  });

  it('không cho đặt cứng hình thức thuê', () => {
    for (const rentalMode of ['daily', 'monthly']) {
      expect(roomInputSchema.safeParse({ name: '101', propertyId, rentalMode }).success).toBe(false);
      expect(roomUpdateSchema.safeParse({ rentalMode }).success).toBe(false);
    }
  });
});
