import type { PropertySummary } from '@mestay/shared';
import { expect, it } from 'vitest';
import { validProperty } from './property-filter';

const property = (id: string, isActive = true): PropertySummary => ({
  id, name: id, businessType: 'apartment', features: ['daily', 'monthly'], purpose: null, signName: null, address: null,
  city: 'Đà Nẵng', isActive, roomCount: 1, readOnly: false,
});

it('chỉ giữ tòa đã chọn khi còn trong danh sách được xem', () => {
  const properties = [property('a'), property('paused', false)];
  expect(validProperty('', properties)).toBe('');
  expect(validProperty('a', properties)).toBe('a');
  // Tòa đã xóa hoặc bị thu hồi quyền: xem tất cả tòa.
  expect(validProperty('gone', properties)).toBe('');
  // Tòa tạm dừng vẫn xem được ở báo cáo, nhưng lịch phòng chỉ có tòa đang hoạt động.
  expect(validProperty('paused', properties)).toBe('paused');
  expect(validProperty('paused', properties, true)).toBe('');
  // Chưa tải xong danh sách tòa: tạm dùng tòa đã lưu.
  expect(validProperty('a', undefined)).toBe('a');
});
