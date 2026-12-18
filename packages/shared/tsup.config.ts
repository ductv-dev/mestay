import { defineConfig } from 'tsup';

export default defineConfig((options) => ({
  entry: ['src/index.ts'],
  format: ['cjs', 'esm'],
  dts: true,
  sourcemap: true,
  // Không xóa dist khi chạy watch (pnpm dev): API khởi động cùng lúc sẽ không tìm thấy
  // file .d.ts trong lúc tsup đang build lại và báo lỗi TS7016.
  clean: !options.watch,
}));
