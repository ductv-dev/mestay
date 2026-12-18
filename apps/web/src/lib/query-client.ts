import { onlineManager, QueryClient } from '@tanstack/react-query';

export function createQueryClient() {
  onlineManager.setOnline(navigator.onLine);
  return new QueryClient({
    defaultOptions: {
      queries: { retry: 1, refetchOnWindowFocus: true, refetchOnReconnect: 'always', staleTime: 15_000 },
      // Gọi api() ngay để từ chối khi mất mạng, tránh xếp hàng ghi rồi tự gửi lại.
      mutations: { networkMode: 'always', retry: false },
    },
  });
}
