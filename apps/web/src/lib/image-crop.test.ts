import { MAX_IMAGE_BYTES } from '@mestay/shared';
import { describe, expect, it } from 'vitest';
import {
  centerFrame, cropPixels, imageFileError, imageSizeError, isStillImage, maxZoom, moveBox, originalCrop,
  resizeFrame, rotateCrop, selectedArea, zoomView,
} from './image-crop';

describe('Chọn vùng ảnh tải lên', () => {
  it('mặc định giữ trọn ảnh, chỉ thu nhỏ khi vượt kích thước lưu', () => {
    expect(cropPixels(originalCrop, 240, 120, true)).toEqual({ x: 0, y: 0, w: 240, h: 120, outW: 240, outH: 120 });
    expect(cropPixels(originalCrop, 4000, 3000, true)).toMatchObject({ outW: 512, outH: 384 });
    expect(cropPixels(originalCrop, 4000, 3000, false)).toMatchObject({ outW: 2048, outH: 1536 });
  });

  it('xoay ảnh dọc ngang nhiều lần vẫn giữ đúng vùng đã chọn và mức phóng', () => {
    let crop = { ...originalCrop, frame: { x: 0.25, y: 0.1, w: 0.5, h: 0.4 }, view: zoomView(originalCrop, 2) };
    const source = { x: 1500, y: 900, w: 1000, h: 600 };
    for (const turns of [1, 2, 3, 0]) {
      crop = rotateCrop(crop, 1);
      expect(crop.turns).toBe(turns);
      expect(cropPixels(crop, 4000, 3000, false)).toEqual({
        ...source, outW: turns % 2 ? 600 : 1000, outH: turns % 2 ? 1000 : 600,
      });
    }
    expect(cropPixels(rotateCrop(crop, -1), 4000, 3000, false)).toMatchObject({ ...source, outW: 600, outH: 1000 });
  });

  it('chọn góc trên trái sau khi xoay phải lấy góc dưới trái của ảnh nguồn', () => {
    const crop = { ...rotateCrop(originalCrop, 1), frame: { x: 0, y: 0, w: 0.5, h: 0.5 } };
    expect(cropPixels(crop, 800, 600, false)).toEqual({ x: 0, y: 300, w: 400, h: 300, outW: 300, outH: 400 });
  });

  it('đổi khung tự do không vượt biên, không lật khi kéo qua góc đối diện', () => {
    const frame = resizeFrame(originalCrop, 'nw', 1.4, 2, 480, 240);
    expect(frame).toEqual({ x: 0.9, y: 0.8, w: 0.1, h: 0.2 });
    expect(moveBox(frame, -5, 5)).toEqual({ ...frame, x: 0, y: 0.8 });
    expect(resizeFrame({ ...originalCrop, frame }, 'nw', -2, -2, 480, 240)).toEqual(originalCrop.frame);
  });

  it.each(['square', 'card'] as const)('khóa tỉ lệ %s theo kích thước hiển thị khi kéo góc', (shape) => {
    for (const ratio of [0.7, 1.7]) {
      const frame = centerFrame(shape, ratio);
      const next = resizeFrame({ ...originalCrop, frame, shape }, 'se', -0.3, -0.1, 360 * ratio, 360);
      expect(next.w * ratio / next.h).toBeCloseTo(shape === 'square' ? 1 : ratio < 1 ? 1 / 1.586 : 1.586);
      expect(next.w).toBeLessThan(frame.w);
      expect(next.x).toBe(frame.x);
      expect(next.y).toBe(frame.y);
    }
  });

  it('phóng quanh điểm chạm và giới hạn di chuyển trong ảnh', () => {
    const focus = { x: 0.4, y: 0.2 };
    const view = zoomView(originalCrop, 2, focus);
    expect(view).toEqual({ x: 0.2, y: 0.1, w: 0.5, h: 0.5 });
    expect(selectedArea({ ...originalCrop, view })).toEqual(view);
    expect(zoomView({ ...originalCrop, view }, 0)).toEqual(originalCrop.view);
    expect(zoomView(originalCrop, 50, focus, { x: 1, y: 1 }).w).toBe(1 / maxZoom);
  });

  it('chặn tệp sai loại, quá dung lượng, quá số điểm ảnh và ảnh động', async () => {
    expect(imageFileError({ size: MAX_IMAGE_BYTES, type: 'image/jpeg' })).toBeNull();
    expect(imageFileError({ size: MAX_IMAGE_BYTES + 1, type: 'image/png' })).toBeTruthy();
    expect(imageFileError({ size: 20, type: 'image/svg+xml' })).toBeTruthy();
    expect(imageSizeError(6000, 6000)).toBeNull();
    expect(imageSizeError(6000, 6001)).toBeTruthy();
    const webp = new File(['RIFF0000WEBPVP8X0000', new Uint8Array([2])], 'a.webp', { type: 'image/webp' });
    const png = new File([new Uint8Array(12), 'acTL', new Uint8Array(4)], 'a.png', { type: 'image/png' });
    expect(await isStillImage(webp)).toBe(false);
    expect(await isStillImage(png)).toBe(false);
  });
});
