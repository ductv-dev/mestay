import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://mestay.io.vn',
  // Trang tĩnh: build ra HTML thuần, host trên Cloudflare Pages.
  // React chỉ dùng cho đảo bảng giá (client:visible): JS chỉ tải khi cuộn tới bảng giá.
  output: 'static',
  build: { format: 'directory' },
  integrations: [react()],
  vite: { plugins: [tailwindcss()] },
});
