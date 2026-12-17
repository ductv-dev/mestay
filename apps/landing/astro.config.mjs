import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://mestay.io.vn',
  // Trang tĩnh: build ra HTML thuần, host trên Cloudflare Pages.
  output: 'static',
  build: { format: 'directory' },
  vite: { plugins: [tailwindcss()] },
});
