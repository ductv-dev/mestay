import { onlineManager } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { api } from './api';
import { createQueryClient } from './query-client';

afterEach(() => {
  onlineManager.setOnline(true);
  vi.unstubAllGlobals();
});

it.each(['POST', 'PATCH', 'DELETE'])('từ chối %s ngay khi mất mạng, không chờ gửi lại', async (method) => {
  const browser = { onLine: false };
  const fetch = vi.fn();
  vi.stubGlobal('navigator', browser);
  vi.stubGlobal('fetch', fetch);
  const client = createQueryClient();
  const mutation = client.getMutationCache().build(client, {
    mutationFn: () => api('/bookings', { method }),
  });

  await expect(mutation.execute(undefined)).rejects.toMatchObject({ status: 0 });
  browser.onLine = true;
  onlineManager.setOnline(true);
  await client.resumePausedMutations();
  expect(fetch).not.toHaveBeenCalled();
  client.clear();
});

it('không dùng bộ nhớ đệm HTTP cho dữ liệu nghiệp vụ', async () => {
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('window', { location: { origin: 'https://app.example.com' } });
  vi.stubGlobal('localStorage', { getItem: () => null });
  const fetch = vi.fn().mockResolvedValue(Response.json([]));
  vi.stubGlobal('fetch', fetch);

  await api('/bookings');
  expect(fetch).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({ cache: 'no-store' }));
});
