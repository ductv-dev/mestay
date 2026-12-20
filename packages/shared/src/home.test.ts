import { describe, expect, it } from 'vitest';
import { homeInputSchema, imageUploadSchema, residentsSchema } from './schemas';

describe('Hồ sơ Home và ảnh lưu trú', () => {
  it('yêu cầu tên và điện thoại, cho phép bỏ email, địa chỉ, logo', () => {
    const input = { name: ' NM Home ', phone: '+84 905 123 456' };
    expect(homeInputSchema.parse(input)).toEqual({ ...input, name: 'NM Home', email: '', address: '', logoId: null });
    for (const invalid of [{ name: '  ' }, { phone: '' }, { phone: '123' }, { email: 'sai' }, { tenantId: 'x' }]) {
      expect(homeInputSchema.safeParse({ ...input, ...invalid }).success).toBe(false);
    }
  });

  it('ràng buộc giấy tờ theo tòa, logo theo Home, chỉ nhận mã ảnh UUID', () => {
    const propertyId = 'dccc5bc1-2147-4639-81fa-f3c00fb969d0';
    expect(imageUploadSchema.safeParse({ kind: 'visa', propertyId }).success).toBe(true);
    expect(imageUploadSchema.safeParse({ kind: 'visa' }).success).toBe(false);
    expect(imageUploadSchema.safeParse({ kind: 'logo', propertyId }).success).toBe(false);
    const person = { type: 'vietnamese', name: 'An', registeredOn: null, registeredUntil: null };
    expect(residentsSchema.safeParse([person, { ...person, documents: { idFront: propertyId } }]).success).toBe(true);
    for (const documents of [{ logo: propertyId }, { idFront: 'https://example.com/a.jpg' }]) {
      expect(residentsSchema.safeParse([{ ...person, documents }]).success).toBe(false);
    }
  });
});
