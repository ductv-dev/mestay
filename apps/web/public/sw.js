// Nhúng trang báo mất mạng để mở được cả khi không tải được JS, CSS hay ảnh.
const offlinePage = `<!doctype html>
<html lang="vi">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#0f766e">
    <title>Mất kết nối · MeStay</title>
    <style>
      body { margin: 0; min-height: 100vh; min-height: 100dvh; display: grid; place-items: center;
        font: 1rem/1.5 system-ui, sans-serif; text-align: center; color: #171717; background: #fafafa }
      main { padding: 1.5rem; max-width: 21rem }
      strong { color: #0f766e }
      h1 { margin: 1rem 0 .5rem; font-size: 1.25rem }
      p { color: #525252; font-size: .9rem; margin: 0 0 1.5rem }
      button { background: #0f766e; color: white; font: inherit; border: 0; border-radius: .6rem;
        padding: .65rem 1.5rem; cursor: pointer }
    </style>
  </head>
  <body>
    <main>
      <strong>MeStay</strong>
      <h1>Mất kết nối</h1>
      <p>Kiểm tra kết nối mạng để xem lịch phòng và quản lý booking.</p>
      <button onclick="location.reload()">Thử lại</button>
    </main>
    <script>window.addEventListener('online', () => location.reload())</script>
  </body>
</html>`;

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.mode !== 'navigate') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || /^\/api(?:\/|$)/.test(url.pathname)) return;

  // Chỉ thay thế trang khi lỗi mạng. Không lưu phản hồi hoặc can thiệp vào API.
  event.respondWith(
    fetch(request, { cache: 'no-store' }).catch(() =>
      new Response(offlinePage, {
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      }),
    ),
  );
});
