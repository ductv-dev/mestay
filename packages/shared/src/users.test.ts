import { describe, expect, it } from 'vitest';
import { userUpdateSchema } from './schemas';

const propertyId = 'a03704c7-14e6-4108-bdaf-c53ed438ccc9';
const employee = {
  email: '  Staff@Example.com ',
  fullName: ' Lễ tân ',
  role: 'staff',
  propertyIds: [],
  viewPropertyIds: [propertyId],
};

describe('Sửa nhân viên', () => {
  it('cho phép chỉ xem, chuẩn hóa thông tin và gộp tòa trùng', () => {
    expect(userUpdateSchema.parse({
      ...employee, viewPropertyIds: [propertyId, propertyId.toUpperCase()],
    })).toEqual({ ...employee, email: 'staff@example.com', fullName: 'Lễ tân' });
  });

  it('cho phép đổi sang quản lý và chuyển quyền sang vận hành', () => {
    expect(userUpdateSchema.safeParse({
      ...employee, role: 'manager', propertyIds: [propertyId], viewPropertyIds: [],
    }).success).toBe(true);
  });

  it.each([
    { role: 'owner' },
    { role: 'super_admin' },
    { password: 'khong-duoc-doi' },
    { isActive: false },
    { propertyIds: undefined },
    { viewPropertyIds: [] },
    { propertyIds: [propertyId.toUpperCase()] },
    { propertyIds: ['abc'] },
  ])('từ chối dữ liệu không hợp lệ %j', (patch) => {
    expect(userUpdateSchema.safeParse({ ...employee, ...patch }).success).toBe(false);
  });
});
