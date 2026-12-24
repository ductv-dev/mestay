/** Màn chào viết trong index.html (window.mestaySplash). Không có khi chạy test. */
interface Splash {
  started: boolean;
  hide: () => void;
}

declare global {
  interface Window {
    mestaySplash?: Splash;
  }
}

/** Phiên đăng nhập tải quá lâu thì vẫn bỏ màn chào, để app tự hiện trạng thái tải. */
const MAX_WAIT_MS = 4000;

/** Gọi khi React đã chạy: không còn hiện nút "Thử lại" của màn chào nữa. */
export function markAppStarted() {
  const splash = window.mestaySplash;
  if (!splash || splash.started) return;
  splash.started = true;
  setTimeout(() => splash.hide(), MAX_WAIT_MS);
}

/** Vào app: màn chào mờ dần (lần đầu trong phiên thì đợi xong hiệu ứng). */
export function hideSplash() {
  window.mestaySplash?.hide();
}
