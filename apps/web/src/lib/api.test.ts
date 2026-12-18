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

function mockOnline() {
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('window', { location: { origin: 'https://app.example.com' }, dispatchEvent: vi.fn() });
  vi.stubGlobal('localStorage', { getItem: vi.fn(() => 'token'), removeItem: vi.fn() });
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

it.each([200, 502, 504])('xử lý phản hồi HTML %s khi lưu mà không lộ nội dung cổng mạng', async (status) => {
  const fetch = mockOnline().mockResolvedValue(new Response('<html>Bad gateway</html>', { status }));
  await expect(api('/bookings', { method: 'POST' })).rejects.toMatchObject({
    status, outcomeUnknown: true, message: expect.stringMatching(/máy chủ/i),
  });
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('ngắt yêu cầu nếu máy chủ gửi tiêu đề rồi treo khi tải nội dung', async () => {
  vi.useFakeTimers();
  try {
    const fetch = mockOnline().mockImplementation((_url, { signal }) => ({
      ok: true,
      status: 200,
      text: () => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
    }));
    const request = expect(api('/bookings/1', { method: 'PATCH' })).rejects.toMatchObject({
      outcomeUnknown: true, message: expect.stringContaining('quá lâu'),
    });
    await vi.advanceTimersByTimeAsync(15_000);
    await request;
    expect(fetch).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});

it('không tự tải lại khi quyền xem bị thu hồi', async () => {
  const fetch = mockOnline().mockResolvedValue(Response.json({ message: 'Không tìm thấy booking' }, { status: 404 }));
  const client = createQueryClient();
  await expect(client.fetchQuery({ queryKey: ['booking'], queryFn: () => api('/bookings/1') }))
    .rejects.toMatchObject({ status: 404, outcomeUnknown: false });
  expect(fetch).toHaveBeenCalledTimes(1);
  client.clear();
});

it('phản hồi 401 của phiên cũ không xóa token mới', async () => {
  mockOnline().mockImplementation(() => {
    vi.mocked(localStorage.getItem).mockReturnValue('new');
    return Response.json({ message: 'Hết phiên' }, { status: 401 });
  });
  await expect(api('/auth/me')).rejects.toMatchObject({ status: 401 });
  expect(localStorage.removeItem).not.toHaveBeenCalled();
  expect(window.dispatchEvent).not.toHaveBeenCalled();
});

it('hủy yêu cầu đọc cũ khi người dùng thay bộ lọc', async () => {
  const fetch = mockOnline().mockImplementation((_url, { signal }) =>
    new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
  );
  const controller = new AbortController();
  const request = api('/bookings', { signal: controller.signal });
  controller.abort();
  await expect(request).rejects.toMatchObject({ outcomeUnknown: false });
  expect(fetch.mock.calls[0]![1].signal.aborted).toBe(true);
});
