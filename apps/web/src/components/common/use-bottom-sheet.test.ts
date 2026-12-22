import { describe, expect, it } from 'vitest';
import { sheetAction } from './use-bottom-sheet';

describe('Vuốt bảng dưới trên điện thoại', () => {
  it('chỉ mở rộng khi có thêm nội dung và còn chỗ trên màn hình', () => {
    expect(sheetAction({ distance: -100, height: 600, canExpand: true }, 250)).toBe('expand');
    expect(sheetAction({ distance: -100, height: 300, canExpand: false }, 250)).toBe('reset');
  });

  it('không đóng khi chạm hoặc kéo nhẹ rồi thả', () => {
    for (const distance of [-20, 0, 20]) {
      expect(sheetAction({ distance, height: 640, canExpand: true }, 10)).toBe('reset');
    }
  });

  it('phân biệt vuốt nhanh và kéo chậm theo chiều cao bảng', () => {
    const gesture = { distance: 75, height: 640, canExpand: false };
    expect(sheetAction(gesture, 90)).toBe('close');
    expect(sheetAction(gesture, 350)).toBe('reset');
    expect(sheetAction({ ...gesture, height: 300 }, 350)).toBe('close');
    expect(sheetAction({ ...gesture, distance: 150 }, 450)).toBe('close');
  });
});
