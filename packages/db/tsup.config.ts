import { defineConfig } from 'tsup';

export default defineConfig([
  {
    entry: ['src/index.ts'],
    format: ['cjs', 'esm'],
    dts: true,
    sourcemap: true,
    clean: true,
  },
  {
    // Script chạy migration trên production (Railway pre-deploy command).
    entry: ['src/migrate.ts'],
    format: ['cjs'],
    sourcemap: true,
    clean: false,
  },
]);
