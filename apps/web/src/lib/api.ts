import type { ApiErrorBody } from '@mestay/shared';
import { onlineManager } from '@tanstack/react-query';

const BASE = `${(import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')}/api`;
const TOKEN_KEY = 'mestay.token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

const SUPPORT_KEY = 'mestay.supportReturn';

/**
 * Khi quản trị hệ thống đăng nhập thay để hỗ trợ: token quản trị được cất ở đây cùng trang để quay lại,
 * khôi phục khi bấm "Thoát hỗ trợ" hoặc khi phiên hỗ trợ hết hạn.
 */
export const supportReturn = {
  get: (): { token: string; path: string } | null => {
    try {
      const value = JSON.parse(localStorage.getItem(SUPPORT_KEY) ?? 'null') as { token?: unknown; path?: unknown } | null;
      return typeof value?.token === 'string' && typeof value.path === 'string' ? { token: value.token, path: value.path } : null;
    } catch {
      return null;
    }
  },
  set: (value: { token: string; path: string }) => localStorage.setItem(SUPPORT_KEY, JSON.stringify(value)),
  clear: () => localStorage.removeItem(SUPPORT_KEY),
};

/** Quay về tài khoản quản trị đã cất (tải lại trang để xóa sạch dữ liệu của khách hàng). Trả false nếu không có. */
export function restoreSupportReturn() {
  const back = supportReturn.get();
  supportReturn.clear();
  if (!back) return false;
  tokenStore.set(back.token);
  window.location.assign(back.path);
  return true;
}

/** Phản hồi của phiên cũ không được làm mất lần đăng nhập mới ở tab khác. */
export function expireSession(token: string | null) {
  if (!token || tokenStore.get() !== token) return;
  // Phiên hỗ trợ hết hạn hoặc bị thu hồi: quay lại tài khoản quản trị thay vì đăng xuất.
  const back = supportReturn.get();
  if (back && back.token !== token && restoreSupportReturn()) return;
  supportReturn.clear();
  tokenStore.clear();
  window.dispatchEvent(new Event('mestay:unauthorized'));
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public issues: ApiErrorBody['issues'] = [],
    public outcomeUnknown = false,
  ) {
    super(message);
  }
}

type Query = Record<string, string | number | undefined | null>;

export async function api<T>(
  path: string,
  options: { method?: string; body?: unknown; query?: Query; signal?: AbortSignal; image?: boolean } = {},
): Promise<T> {
  if (!navigator.onLine || !onlineManager.isOnline()) {
    throw new ApiError(0, 'Mất kết nối. Hãy thử lại khi có mạng.');
  }
  const url = new URL(BASE + path, window.location.origin);
  for (const [k, v] of Object.entries(options.query ?? {})) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  }
  const token = tokenStore.get();
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (options.signal?.aborted) cancel();
  else options.signal?.addEventListener('abort', cancel, { once: true });
  const multipart = options.body instanceof FormData;
  const timer = setTimeout(() => controller.abort(), multipart ? 60_000 : 15_000);
  const writing = (options.method ?? 'GET') !== 'GET';
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
      method: options.method ?? 'GET',
      headers: {
        ...(options.body !== undefined && !multipart ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: options.body instanceof FormData ? options.body : JSON.stringify(options.body),
    });
    if (res.status === 401) expireSession(token);
    if (res.status === 204) return undefined as T;
    if (options.image && res.ok) return await res.blob() as T;
    if ((multipart || options.image) && res.status === 503) {
      throw new ApiError(503, 'Kho ảnh chưa sẵn sàng. Vui lòng kiểm tra cấu hình lưu ảnh hoặc thử lại sau.');
    }
    if (res.status >= 500 || res.status === 408) {
      throw new ApiError(res.status, 'Máy chủ MeStay tạm thời không phản hồi. Vui lòng thử lại.', [], writing);
    }
    const text = await res.text();
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      throw new ApiError(res.status, 'Phản hồi từ máy chủ không hợp lệ. Vui lòng thử lại.', [], writing && res.ok);
    }
    if (!res.ok) {
      const body = data as Partial<ApiErrorBody> | undefined;
      const message = Array.isArray(body?.message) ? body.message.join(', ') : body?.message;
      throw new ApiError(res.status, message ?? `Lỗi ${res.status}`, body?.issues ?? []);
    }
    return data as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const message = !navigator.onLine
      ? 'Mất kết nối. Hãy thử lại khi có mạng.'
      : controller.signal.aborted
        ? 'Máy chủ phản hồi quá lâu. Vui lòng thử lại.'
        : 'Không kết nối được máy chủ. Kiểm tra mạng và thử lại.';
    throw new ApiError(0, message, [], writing);
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', cancel);
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return 'Đã có lỗi xảy ra';
}
