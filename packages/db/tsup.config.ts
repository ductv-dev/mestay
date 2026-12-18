import { defineConfig } from 'tsup';

export default defineConfig((options) => [
  {
    entry: ['src/index.ts'],
    format: ['cjs', 'esm'],
    dts: true,
    sourcemap: true,
    // Không xóa dist khi chạy watch (pnpm dev), xem packages/shared/tsup.config.ts.
    clean: !options.watch,
  },
  {
    // Script chạy migration trên production (Railway pre-deploy command).
    entry: ['src/migrate.ts'],
    format: ['cjs'],
    sourcemap: true,
    clean: false,
  },
]);
