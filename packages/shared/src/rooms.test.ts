import { describe, expect, it } from 'vitest';
import { effectiveRentalMode, rentalAllows, roomSequence } from './rooms';
import { bulkRoomsSchema, propertyInputSchema, propertyUpdateSchema, roomInputSchema, roomUpdateSchema } from './schemas';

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
});

describe('Hình thức cho thuê theo tòa và phòng', () => {
  it('tòa bật cả hai thì theo phòng, tòa bật một thì mọi phòng theo tòa', () => {
    expect(effectiveRentalMode(['daily', 'monthly'], 'monthly')).toBe('monthly');
    expect(effectiveRentalMode(['daily', 'monthly'], 'flexible')).toBe('flexible');
    expect(effectiveRentalMode(['daily'], 'monthly')).toBe('daily');
    expect(effectiveRentalMode(['monthly'], 'daily')).toBe('monthly');
    expect(rentalAllows('flexible', 'daily')).toBe(true);
    expect(rentalAllows('monthly', 'daily')).toBe(false);
    expect(rentalAllows('monthly', 'monthly')).toBe(true);
  });

  it('nhận cả ba hình thức của phòng, mặc định thuê ngày và tháng', () => {
    expect(roomInputSchema.parse({ propertyId, name: '101' }).rentalMode).toBe('flexible');
    expect(roomUpdateSchema.parse({ rentalMode: 'monthly' })).toEqual({ rentalMode: 'monthly' });
    expect(roomUpdateSchema.safeParse({ rentalMode: 'hourly' }).success).toBe(false);
  });

  it('lấy tính năng mặc định theo mô hình, bỏ trùng và giữ thứ tự cố định', () => {
    const base = { name: 'Tòa A' };
    expect(propertyInputSchema.parse(base)).toMatchObject({ businessType: 'apartment', features: ['daily', 'monthly'] });
    expect(propertyInputSchema.parse({ ...base, businessType: 'boarding_house' }).features).toEqual(['monthly']);
    expect(propertyInputSchema.parse({ ...base, businessType: 'hotel', features: ['monthly', 'daily', 'monthly'] }).features)
      .toEqual(['daily', 'monthly']);
    expect(propertyUpdateSchema.safeParse({ features: [] }).success).toBe(false);
    expect(propertyUpdateSchema.parse({ businessType: 'hotel' })).toEqual({ businessType: 'hotel' });
  });
});
