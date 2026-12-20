import { describe, expect, it } from 'vitest';
import { adminUserInputSchema, adminUserUpdateSchema, resetPasswordSchema, userUpdateSchema } from './schemas';

const propertyId = 'a03704c7-14e6-4108-bdaf-c53ed438ccc9';
const employee = {
  email: '  Staff@Example.com ',
  fullName: ' Lễ tân ',
  role: 'staff',
  propertyIds: [],
  viewPropertyIds: [propertyId],
};

describe('Quản trị người dùng theo khách hàng', () => {
  const owner = { ...employee, role: 'owner', viewPropertyIds: [] };
  it('cho phép sửa chủ đầu tư và phân quyền nhân viên', () => {
    expect(adminUserUpdateSchema.parse(owner).role).toBe('owner');
    expect(adminUserUpdateSchema.parse(employee).viewPropertyIds).toEqual([propertyId]);
    expect(adminUserInputSchema.parse({ ...owner, password: 'temporary' }).propertyIds).toEqual([]);
  });
  it.each([
    { ...owner, role: 'super_admin' }, { ...employee, role: 'owner' }, { ...employee, viewPropertyIds: [] },
    { ...employee, propertyIds: [propertyId] }, { ...owner, tenantId: propertyId }, { ...employee, isActive: true },
  ])('từ chối gán sai vai trò, phạm vi hoặc trường đặc quyền %j', (data) => {
    expect(adminUserInputSchema.safeParse({ ...data, password: 'temporary' }).success).toBe(false);
    expect(adminUserUpdateSchema.safeParse(data).success).toBe(false);
  });
  it('đặt lại mật khẩu bằng thao tác riêng', () => {
    expect(adminUserUpdateSchema.safeParse({ ...owner, password: 'temporary' }).success).toBe(false);
    expect(resetPasswordSchema.safeParse({ password: 'short' }).success).toBe(false);
    expect(resetPasswordSchema.safeParse({ password: 'temporary', role: 'owner' }).success).toBe(false);
    expect(resetPasswordSchema.safeParse({ password: 'temporary' }).success).toBe(true);
  });
});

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
