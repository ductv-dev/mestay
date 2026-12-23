import { describe, expect, it } from 'vitest';
import {
  exitDuration, exitEase, releaseEase, releaseVelocity, rubberBand, settleDuration, settleSheet, sheetFrame,
} from './use-bottom-sheet';

const stops = { rest: 500, max: 800 };
const fixed = { rest: 500, max: 500 };

describe('Vuốt bảng dưới trên điện thoại', () => {
  it('kéo quá giới hạn thì nặng dần và không vượt quá lực cản tối đa', () => {
    expect(rubberBand(0)).toBe(0);
    expect(rubberBand(40)).toBeLessThan(40);
    expect(rubberBand(200)).toBeGreaterThan(rubberBand(100));
    expect(rubberBand(10_000)).toBeLessThan(80);
  });

  it('mép trên bám theo ngón tay giữa các mức chiều cao', () => {
    expect(sheetFrame(650, stops)).toEqual({ height: 650, offset: 0 });
    expect(sheetFrame(400, stops)).toEqual({ height: 500, offset: 100 });
    const stretched = sheetFrame(900, stops);
    expect(stretched.height).toBe(800);
    expect(stretched.offset).toBeLessThan(0);
    expect(stretched.offset).toBeGreaterThan(-80);
  });

  it('lấy vận tốc ở đoạn cuối, dừng tay trước khi thả thì bằng 0', () => {
    const samples = [{ y: 0, time: 0 }, { y: 200, time: 300 }, { y: 210, time: 316 }, { y: 230, time: 332 }];
    expect(releaseVelocity(samples, 340)).toBeCloseTo(30 / 32);
    expect(releaseVelocity(samples, 500)).toBe(0);
    expect(releaseVelocity([{ y: 0, time: 0 }], 10)).toBe(0);
  });

  it('không đóng khi chạm hoặc kéo nhẹ rồi thả, kể cả khi ngón tay lướt nhanh', () => {
    for (const distance of [6, 20, 32]) {
      expect(settleSheet({ top: 500 - distance, velocity: 3, distance }, fixed)).toBe('rest');
    }
  });

  it('vuốt nhanh đóng với quãng ngắn, kéo chậm phải qua ngưỡng', () => {
    expect(settleSheet({ top: 455, velocity: 1, distance: 45 }, fixed)).toBe('close');
    expect(settleSheet({ top: 420, velocity: 0.1, distance: 80 }, fixed)).toBe('rest');
    expect(settleSheet({ top: 390, velocity: 0, distance: 110 }, fixed)).toBe('close');
    // Kéo xuống quá ngưỡng rồi kéo ngược lên trước khi thả thì giữ bảng lại.
    expect(settleSheet({ top: 390, velocity: -1, distance: 110 }, fixed)).toBe('rest');
    // Bảng thấp cần quãng kéo ngắn hơn.
    expect(settleSheet({ top: 225, velocity: 0, distance: 75 }, { rest: 300, max: 300 })).toBe('close');
  });

  it('đang mở rộng thì vuốt xuống thu gọn trước, chỉ vuốt rất mạnh mới đóng thẳng', () => {
    expect(settleSheet({ top: 700, velocity: 0, distance: 100 }, stops)).toBe('max');
    expect(settleSheet({ top: 640, velocity: 0, distance: 160 }, stops)).toBe('rest');
    expect(settleSheet({ top: 740, velocity: 1.2, distance: 60 }, stops)).toBe('rest');
    expect(settleSheet({ top: 740, velocity: 3, distance: 60 }, stops)).toBe('close');
    expect(settleSheet({ top: 400, velocity: 0, distance: 400 }, stops)).toBe('close');
  });

  it('mở rộng khi kéo quá nửa đường hoặc vuốt nhanh lên, chỉ khi còn nội dung', () => {
    expect(settleSheet({ top: 660, velocity: 0, distance: 160 }, stops)).toBe('max');
    expect(settleSheet({ top: 600, velocity: 0, distance: 100 }, stops)).toBe('rest');
    expect(settleSheet({ top: 560, velocity: -1, distance: 60 }, stops)).toBe('max');
    expect(settleSheet({ top: 600, velocity: -2, distance: 100 }, fixed)).toBe('rest');
  });

  it('thời gian trượt giữ được vận tốc lúc thả tay', () => {
    expect(settleDuration(500, 5, 180, 360)).toBe(225);
    expect(settleDuration(500, 1, 180, 360)).toBe(360);
    expect(settleDuration(10, 5, 240, 450)).toBe(240);
    expect(settleDuration(300, 0, 240, 450)).toBe(450);
  });

  it('đường cong lúc thả tay bắt đầu đúng bằng tốc độ ngón tay', () => {
    // Tốc độ trung bình 500/360 px/ms, ngón tay nhanh gấp 2,25 lần: đúng đường cong giống iOS.
    expect(releaseEase(500, 2.25 * (500 / 360), 360)).toBe('cubic-bezier(0.32, 0.72, 0, 1)');
    // Thả khi đứng yên hoặc đang đi ngược hướng: bắt đầu từ từ.
    expect(releaseEase(500, 0, 360)).toBe('cubic-bezier(0.32, 0, 0, 1)');
    expect(releaseEase(500, -1, 360)).toBe('cubic-bezier(0.32, 0, 0, 1)');
    // Vuốt rất nhanh: điểm điều khiển không vượt quá 1 để bảng không vọt quá đích.
    expect(releaseEase(100, 5, 200)).toBe('cubic-bezier(0.1, 1, 0, 1)');
  });

  it('vuốt đóng trượt hết phần còn thấy, đủ chậm để nhìn thấy bảng đi xuống', () => {
    // Thả khi đứng yên: dùng thời gian dài nhất. Vuốt rất nhanh vẫn không dưới 300 ms.
    expect(exitDuration(400, 0)).toBe(480);
    expect(exitDuration(400, 10)).toBe(300);
    expect(exitDuration(400, 2)).toBe(400);
  });

  it('đường cong vuốt đóng bắt đầu bằng tốc độ ngón tay rồi chậm dần, không tăng tốc giữa chừng', () => {
    // 400 px trong 400 ms, ngón tay 2 px/ms: độ dốc đầu 2 = 3 · y1.
    expect(exitEase(400, 2, 400)).toBe('cubic-bezier(0.333, 0.667, 0.667, 1)');
    expect(exitEase(400, 0, 480)).toBe('cubic-bezier(0.333, 0, 0.667, 1)');
    // Nhanh hơn: thu x1 để độ dốc đầu vẫn bằng tốc độ ngón tay mà không vọt quá đích.
    expect(exitEase(400, 6, 300)).toBe('cubic-bezier(0.222, 1, 0.667, 1)');
    // Kiểm tra tốc độ giảm dần dọc đường cong khi độ dốc đầu từ 1,5 trở lên.
    for (const [x1, y1] of [[1 / 3, 0.5], [1 / 3, 0.667], [0.222, 1]] as const) {
      const slope = (t: number) => {
        const dx = 3 * (1 - t) ** 2 * x1 + 6 * (1 - t) * t * (0.667 - x1) + 3 * t ** 2 * (1 - 0.667);
        const dy = 3 * (1 - t) ** 2 * y1 + 6 * (1 - t) * t * (1 - y1);
        return dy / dx;
      };
      for (let t = 0.05; t < 1; t += 0.05) expect(slope(t)).toBeLessThanOrEqual(slope(t - 0.05) + 1e-9);
    }
  });
});
