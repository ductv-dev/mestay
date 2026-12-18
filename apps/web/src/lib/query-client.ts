import { onlineManager, QueryClient } from '@tanstack/react-query';
import { ApiError } from './api';

export function createQueryClient() {
  onlineManager.setOnline(navigator.onLine);
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (attempt, error) => attempt < 1 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
        refetchOnWindowFocus: 'always',
        refetchOnReconnect: 'always',
        staleTime: 15_000,
      },
      // Gọi api() ngay để từ chối khi mất mạng, tránh xếp hàng ghi rồi tự gửi lại.
      mutations: { networkMode: 'always', retry: false },
    },
  });
}
