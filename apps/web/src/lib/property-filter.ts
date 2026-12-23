import type { PropertySummary } from '@mestay/shared';
import { useCallback, useSyncExternalStore } from 'react';
import { useUser } from '@/lib/auth';
import { useProperties } from '@/lib/queries';

const PREFIX = 'mestay.property.';
const listeners = new Set<() => void>();
// Dự phòng khi trình duyệt không cho dùng localStorage (chế độ riêng tư…).
const memory = new Map<string, string>();

function read(key: string) {
  const unsaved = memory.get(key);
  if (unsaved !== undefined) return unsaved;
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function write(key: string, value: string) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
    memory.delete(key);
  } catch {
    // Vẫn đổi được tòa trong phiên này khi không lưu được.
    memory.set(key, value);
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Đổi tòa ở tab khác cũng cập nhật tab này.
  const onStorage = (event: StorageEvent) => {
    if (!event.key || event.key.startsWith(PREFIX)) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/**
 * Tòa đang chọn, dùng chung cho Tổng quan, Lịch, Booking, Khách, Thuê tháng, Báo cáo
 * và được nhớ cho lần mở sau. '' = tất cả tòa.
 * Tòa đã xóa hoặc không còn quyền xem coi như chưa chọn; `activeOnly` bỏ qua cả tòa tạm dừng.
 */
export function usePropertyFilter({ activeOnly = false } = {}): [string, (propertyId: string) => void] {
  const user = useUser();
  const key = PREFIX + user.id;
  const stored = useSyncExternalStore(subscribe, () => read(key));
  const { data: properties } = useProperties();
  const set = useCallback((propertyId: string) => write(key, propertyId), [key]);
  return [validProperty(stored, properties, activeOnly), set];
}

/** Tòa đã lưu còn dùng được không; khi danh sách tòa chưa tải thì tạm giữ để khỏi tải dữ liệu hai lần. */
export function validProperty(stored: string, properties: PropertySummary[] | undefined, activeOnly = false) {
  if (!stored || !properties) return stored;
  const property = properties.find((p) => p.id === stored);
  return property && (!activeOnly || property.isActive) ? stored : '';
}
