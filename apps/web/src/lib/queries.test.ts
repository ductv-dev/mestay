import type { BookingDetail } from '@mestay/shared';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { keys, refreshBookingViews } from './queries';
import { resumeSync } from './sync';
import { createQueryClient } from './query-client';

const client = new QueryClient();
const booking = { id: 'b', version: 2, guestName: 'Khách B' } as BookingDetail;
const list = [...keys.bookingLists, { from: '2026-12-01', to: '2026-12-31' }];
const calendar = [...keys.calendar, '2026-12-01', '2026-12-31', ''];
const revenue = [...keys.reports, 'revenue', '2026-12-01', '2026-12-31', ''];

afterEach(() => {
  client.clear();
  vi.unstubAllGlobals();
});

it('dùng kết quả lưu thay cho GET chi tiết và giữ nguyên cache của booking khác', async () => {
  client.setQueryData(keys.booking('b'), { version: 1 });
  const fetch = vi.fn();
  const observer = new QueryObserver(client, { queryKey: keys.booking('b'), queryFn: fetch, staleTime: 15_000 });
  const unsubscribe = observer.subscribe(() => {});
  const affected = [list, calendar, revenue, keys.history('b')];
  const unchanged = [keys.deleted, keys.booking('other'), keys.history('other'), keys.roomOptions, keys.channels];
  for (const key of [...affected, ...unchanged]) client.setQueryData(key, []);
  await refreshBookingViews(client, { kind: 'save', booking });
  expect(fetch).not.toHaveBeenCalled();
  expect(client.getQueryData(keys.booking('b'))).toEqual(booking);
  for (const key of affected) expect(client.getQueryState(key)?.isInvalidated).toBe(true);
  for (const key of unchanged) expect(client.getQueryState(key)?.isInvalidated).toBe(false);
  unsubscribe();
});

it('không ghi đè phiên bản mới hơn hoặc thêm lại dữ liệu sau khi xóa cache', async () => {
  client.setQueryData(keys.booking('b'), { version: 3 });
  await refreshBookingViews(client, { kind: 'save', booking });
  expect(client.getQueryData(keys.booking('b'))).toEqual({ version: 3 });
  client.clear();
  await refreshBookingViews(client, { kind: 'save', booking });
  expect(client.getQueryData(keys.booking('b'))).toBeUndefined();
});

it.each(['delete', 'receipt'] as const)('loại bỏ chi tiết cũ khi nhận %s', async (kind) => {
  client.setQueryData(keys.booking('b'), booking);
  client.setQueryData(keys.deleted, []);
  await refreshBookingViews(client, { kind, id: 'b' });
  expect(client.getQueryData(keys.booking('b'))).toBeUndefined();
  expect(client.getQueryState(keys.deleted)?.isInvalidated).toBe(kind === 'delete');
});

it('đánh dấu khóa kênh chỉ cập nhật lịch, tổng quan và lịch sử liên quan', async () => {
  for (const key of [keys.today, keys.history('b'), list, calendar, revenue]) client.setQueryData(key, []);
  await refreshBookingViews(client, { kind: 'closure', booking });
  for (const key of [calendar, keys.today, keys.history('b')]) expect(client.getQueryState(key)?.isInvalidated).toBe(true);
  for (const key of [list, revenue]) expect(client.getQueryState(key)?.isInvalidated).toBe(false);
});

it('ưu tiên đồng bộ lịch khi quay lại app, bỏ qua danh mục còn mới', () => {
  vi.stubGlobal('navigator', { onLine: true });
  const app = createQueryClient();
  const catalog = new QueryObserver(app, { queryKey: keys.channels, initialData: [] });
  const schedule = new QueryObserver(app, { queryKey: calendar, initialData: [], ...resumeSync });
  expect(catalog.shouldFetchOnWindowFocus()).toBe(false);
  expect(catalog.shouldFetchOnReconnect()).toBe(false);
  expect(schedule.shouldFetchOnWindowFocus()).toBe(true);
  expect(schedule.shouldFetchOnReconnect()).toBe(true);
  app.clear();
});
