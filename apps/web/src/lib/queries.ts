import type {
  AuditLogEntry,
  Booking,
  BookingDetail,
  BookingInput,
  BookingReceipt,
  BookingUpdate,
  CalendarResponse,
  DeletedBooking,
  PropertyDetail,
  PropertySummary,
  RevenueReport,
  RoomDetail,
  SyncConflict,
  TenantChannel,
  TodaySummary,
} from '@mestay/shared';
import { todayIso } from '@mestay/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { SYNC_INTERVAL } from './sync';
import { useActionMutation } from './use-action-mutation';

export const keys = {
  properties: ['properties'] as const,
  property: (id: string) => ['properties', id] as const,
  room: (id: string) => ['rooms', id] as const,
  bookings: ['bookings'] as const,
  receipt: (id: string | null) => ['booking-receipt', id] as const,
  calendar: ['calendar'] as const,
  reports: ['reports'] as const,
  conflicts: ['sync-conflicts'] as const,
  roomListings: (id: string) => ['rooms', id, 'listings'] as const,
  roomOptions: ['room-options'] as const,
  channels: ['channels'] as const,
  users: ['users'] as const,
  tenants: ['admin', 'tenants'] as const,
  adminChannels: ['admin', 'channels'] as const,
};

export const useProperties = () =>
  useQuery({ queryKey: keys.properties, queryFn: () => api<PropertySummary[]>('/properties') });

export const useProperty = (id: string) =>
  useQuery({ queryKey: keys.property(id), queryFn: () => api<PropertyDetail>(`/properties/${id}`) });

export const useRoom = (id: string) =>
  useQuery({ queryKey: keys.room(id), queryFn: () => api<RoomDetail>(`/rooms/${id}`) });

/** Mọi kênh đang hoạt động, kèm cờ enabled của khách hàng. */
export const useChannels = () =>
  useQuery({
    queryKey: keys.channels,
    queryFn: () => api<TenantChannel[]>('/channels'),
    staleTime: 5 * 60_000,
  });

export const useCalendar = (from: string, to: string, propertyId?: string) =>
  useQuery({
    refetchInterval: SYNC_INTERVAL,
    queryKey: [...keys.calendar, from, to, propertyId ?? ''],
    queryFn: () => api<CalendarResponse>('/calendar', { query: { from, to, propertyId } }),
  });

/** Danh sách tòa + phòng đang hoạt động, dùng cho ô chọn phòng. */
export const useRoomOptions = () =>
  useQuery({
    queryKey: keys.roomOptions,
    queryFn: async () => {
      const today = todayIso();
      const res = await api<CalendarResponse>('/calendar', { query: { from: today, to: today } });
      return res.properties;
    },
    refetchOnMount: 'always',
    refetchInterval: SYNC_INTERVAL,
  });

export const useBookings = (query: {
  from: string;
  to: string;
  propertyId?: string;
  channelId?: string;
  q?: string;
}) =>
  useQuery({
    refetchInterval: SYNC_INTERVAL,
    queryKey: [...keys.bookings, query],
    queryFn: () => api<Booking[]>('/bookings', { query }),
  });

export const useBooking = (id: string | null) =>
  useQuery({
    queryKey: [...keys.bookings, 'detail', id],
    queryFn: () => api<BookingDetail>(`/bookings/${id}`),
    enabled: !!id,
    gcTime: 0,
    refetchInterval: SYNC_INTERVAL,
    refetchOnMount: 'always',
  });

export function useBookingReceipt(requestId: string | null) {
  return useQuery({
    queryKey: keys.receipt(requestId),
    enabled: !!requestId,
    queryFn: async () => {
      const result = await api<BookingReceipt>(`/bookings/requests/${requestId}`);
      if (result.bookingId !== null && typeof result.bookingId !== 'string') {
        throw new Error('Chưa xác minh được kết quả lưu.');
      }
      return result;
    },
    retry: false,
  });
}

export const useBookingHistory = (id: string | null, enabled = true) =>
  useQuery({
    queryKey: [...keys.bookings, 'history', id],
    queryFn: () => api<AuditLogEntry[]>(`/bookings/${id}/history`),
    enabled: !!id && enabled,
  });

export const useDeletedBookings = () =>
  useQuery({
    queryKey: [...keys.bookings, 'deleted'],
    queryFn: () => api<DeletedBooking[]>('/bookings/deleted', { query: { limit: 200 } }),
  });

export const useRevenue = (from: string, to: string, propertyId?: string) =>
  useQuery({
    queryKey: [...keys.reports, 'revenue', from, to, propertyId ?? ''],
    queryFn: () => api<RevenueReport>('/reports/revenue', { query: { from, to, propertyId } }),
  });

export function useToday(today: string) {
  return useQuery({
    queryKey: [...keys.reports, 'today', today],
    queryFn: () => api<TodaySummary>('/reports/today'),
    refetchInterval: SYNC_INTERVAL,
  });
}

export const useConflicts = () =>
  useQuery({
    queryKey: keys.conflicts,
    queryFn: () => api<SyncConflict[]>('/sync-conflicts'),
    refetchInterval: 60_000,
  });

/** Sau khi booking thay đổi thì làm mới mọi màn hình liên quan. */
export function useInvalidateBookingViews() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: keys.bookings }),
      qc.invalidateQueries({ queryKey: keys.calendar }),
      qc.invalidateQueries({ queryKey: keys.reports }),
      qc.invalidateQueries({ queryKey: keys.conflicts }),
    ]);
}

export function useSaveBooking() {
  const invalidate = useInvalidateBookingViews();
  return useActionMutation({
    mutationFn: (args: { id?: string; data: BookingInput | BookingUpdate }) =>
      args.id
        ? api<BookingDetail>(`/bookings/${args.id}`, { method: 'PATCH', body: args.data })
        : api<BookingDetail>('/bookings', { method: 'POST', body: args.data }),
    onSuccess: () => { void invalidate(); },
  });
}

export function useDeleteBooking() {
  const invalidate = useInvalidateBookingViews();
  return useActionMutation({
    mutationFn: (args: { id: string; reason?: string }) =>
      api<void>(`/bookings/${args.id}`, { method: 'DELETE', body: { reason: args.reason } }),
    onSuccess: invalidate,
  });
}

export function useRestoreBooking() {
  const invalidate = useInvalidateBookingViews();
  return useActionMutation({
    mutationFn: (id: string) => api<BookingDetail>(`/bookings/${id}/restore`, { method: 'POST' }),
    onSuccess: invalidate,
  });
}

export function useSetClosure() {
  const invalidate = useInvalidateBookingViews();
  return useActionMutation({
    mutationFn: (args: { id: string; channelId: string; closed: boolean }) =>
      api<BookingDetail>(`/bookings/${args.id}/closures/${args.channelId}`, {
        method: 'PUT',
        body: { closed: args.closed },
      }),
    onSuccess: invalidate,
  });
}

export function useResolveConflict() {
  const invalidate = useInvalidateBookingViews();
  return useActionMutation({
    mutationFn: (id: string) => api<void>(`/sync-conflicts/${id}/resolve`, { method: 'POST' }),
    onSuccess: invalidate,
  });
}
