import type {
  Booking,
  BookingInput,
  BookingUpdate,
  CalendarResponse,
  PropertyDetail,
  PropertySummary,
  RevenueReport,
  RoomDetail,
  SyncConflict,
  TodaySummary,
} from '@mestay/shared';
import { todayIso } from '@mestay/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';

export const keys = {
  properties: ['properties'] as const,
  property: (id: string) => ['properties', id] as const,
  room: (id: string) => ['rooms', id] as const,
  bookings: ['bookings'] as const,
  calendar: ['calendar'] as const,
  reports: ['reports'] as const,
  conflicts: ['sync-conflicts'] as const,
  roomOptions: ['room-options'] as const,
  users: ['users'] as const,
  tenants: ['admin', 'tenants'] as const,
};

export const useProperties = () =>
  useQuery({ queryKey: keys.properties, queryFn: () => api<PropertySummary[]>('/properties') });

export const useProperty = (id: string) =>
  useQuery({ queryKey: keys.property(id), queryFn: () => api<PropertyDetail>(`/properties/${id}`) });

export const useRoom = (id: string) =>
  useQuery({ queryKey: keys.room(id), queryFn: () => api<RoomDetail>(`/rooms/${id}`) });

export const useCalendar = (from: string, to: string, propertyId?: string) =>
  useQuery({
    queryKey: [...keys.calendar, from, to, propertyId ?? ''],
    queryFn: () => api<CalendarResponse>('/calendar', { query: { from, to, propertyId } }),
    placeholderData: (prev) => prev,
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
    staleTime: 60_000,
  });

export const useBookings = (query: {
  from: string;
  to: string;
  propertyId?: string;
  status?: string;
  source?: string;
  q?: string;
}) =>
  useQuery({
    queryKey: [...keys.bookings, query],
    queryFn: () => api<Booking[]>('/bookings', { query }),
    placeholderData: (prev) => prev,
  });

export const useBooking = (id: string | null) =>
  useQuery({
    queryKey: [...keys.bookings, 'detail', id],
    queryFn: () => api<Booking>(`/bookings/${id}`),
    enabled: !!id,
  });

export const useRevenue = (from: string, to: string, propertyId?: string) =>
  useQuery({
    queryKey: [...keys.reports, 'revenue', from, to, propertyId ?? ''],
    queryFn: () => api<RevenueReport>('/reports/revenue', { query: { from, to, propertyId } }),
    placeholderData: (prev) => prev,
  });

export const useToday = () =>
  useQuery({
    queryKey: [...keys.reports, 'today'],
    queryFn: () => api<TodaySummary>('/reports/today'),
    refetchInterval: 60_000,
  });

export const useConflicts = () =>
  useQuery({
    queryKey: keys.conflicts,
    queryFn: () => api<SyncConflict[]>('/sync-conflicts'),
    refetchInterval: 60_000,
  });

/** Sau khi booking thay đổi thì làm mới mọi màn hình liên quan. */
function useInvalidateBookingViews() {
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
  return useMutation({
    mutationFn: (args: { id?: string; data: BookingInput | BookingUpdate }) =>
      args.id
        ? api<Booking>(`/bookings/${args.id}`, { method: 'PATCH', body: args.data })
        : api<Booking>('/bookings', { method: 'POST', body: args.data }),
    onSuccess: invalidate,
  });
}

export function useCancelBooking() {
  const invalidate = useInvalidateBookingViews();
  return useMutation({
    mutationFn: (id: string) => api<Booking>(`/bookings/${id}/cancel`, { method: 'POST' }),
    onSuccess: invalidate,
  });
}

export function useResolveConflict() {
  const invalidate = useInvalidateBookingViews();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/sync-conflicts/${id}/resolve`, { method: 'POST' }),
    onSuccess: invalidate,
  });
}
