import type {
  AuditLogEntry,
  AvailabilityResponse,
  Booking,
  BookingDetail,
  BookingInput,
  BookingReceipt,
  BookingUpdate,
  CalendarProperty,
  CalendarResponse,
  DeletedBooking,
  GuestQuery,
  GuestStay,
  LandingStatus,
  LeaseChange,
  LeaseDetail,
  LeaseInput,
  LeasePayment,
  LeaseSummary,
  PaymentOption,
  PaymentOptionInput,
  Plan,
  PropertyDetail,
  PropertySummary,
  RevenueReport,
  RoomDetail,
  SyncConflict,
  TenantChannel,
  TenantDetail,
  TodaySummary,
} from '@mestay/shared';
import { useQuery, useQueryClient, type QueryClient, keepPreviousData } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import { api } from './api';
import { BOOKING_INTERVAL, resumeSync } from './sync';
import { useActionMutation } from './use-action-mutation';

const catalogTime = 5 * 60_000;
const bookingSync = { ...resumeSync, refetchInterval: BOOKING_INTERVAL };

export const keys = {
  properties: ['properties'] as const,
  property: (id: string) => ['properties', id] as const,
  rooms: ['rooms'] as const,
  room: (id: string) => ['rooms', id] as const,
  roomListings: (id: string) => ['rooms', id, 'listings'] as const,
  roomDeletion: (id: string) => ['rooms', id, 'deletion'] as const,
  bookings: ['bookings'] as const,
  leases: ['leases'] as const,
  leasePayments: ['lease-payments'] as const,
  paymentOptions: (propertyId: string) => ['lease-payment-options', propertyId] as const,
  lease: (id: string) => ['leases', id] as const,
  bookingLists: ['bookings', 'list'] as const,
  booking: (id: string | null) => ['bookings', 'detail', id] as const,
  history: (id: string | null) => ['bookings', 'history', id] as const,
  deleted: ['bookings', 'deleted'] as const,
  today: ['reports', 'today'] as const,
  receipt: (id: string | null) => ['booking-receipt', id] as const,
  calendar: ['calendar'] as const,
  reports: ['reports'] as const,
  conflicts: ['sync-conflicts'] as const,
  roomOptions: ['room-options'] as const,
  channels: ['channels'] as const,
  users: ['users'] as const,
  tenants: ['admin', 'tenants'] as const,
  tenant: (id: string) => ['admin', 'tenants', id] as const,
  plans: ['admin', 'plans'] as const,
  plansLanding: ['admin', 'plans', 'landing'] as const,
  adminOverview: ['admin', 'overview'] as const,
  homeSubscription: ['home', 'subscription'] as const,
  adminUsers: (tenantId: string) => ['admin', 'users', tenantId] as const,
  adminChannels: ['admin', 'channels'] as const,
};

export const useProperties = (enabled = true) =>
  useQuery({ staleTime: catalogTime, queryKey: keys.properties, queryFn: () => api<PropertySummary[]>('/properties'), enabled });

export const useProperty = (id: string) =>
  useQuery({ staleTime: catalogTime, queryKey: keys.property(id), queryFn: () => api<PropertyDetail>(`/properties/${id}`) });

export const useRoom = (id: string) =>
  useQuery({ staleTime: catalogTime, queryKey: keys.room(id), queryFn: () => api<RoomDetail>(`/rooms/${id}`) });

/** Gói dịch vụ (quản trị hệ thống), sắp theo giá. */
export const usePlans = () =>
  useQuery({ staleTime: catalogTime, queryKey: keys.plans, queryFn: () => api<Plan[]>('/admin/plans') });

/** Landing có tự build lại khi gói trên trang Báo giá đổi không. */
export const useLandingStatus = () =>
  useQuery({ staleTime: catalogTime, queryKey: keys.plansLanding, queryFn: () => api<LandingStatus>('/admin/plans/landing') });

export const useTenant = (id: string) =>
  useQuery({ queryKey: keys.tenant(id), queryFn: ({ signal }) => api<TenantDetail>(`/admin/tenants/${id}`, { signal }) });

/** Mọi kênh đang hoạt động, kèm cờ enabled của khách hàng. */
export const useChannels = () =>
  useQuery({
    queryKey: keys.channels,
    queryFn: () => api<TenantChannel[]>('/channels'),
    staleTime: 30 * 60_000,
    gcTime: 30 * 60_000,
  });

/** Phòng trống trong [checkIn, checkOut); nằm dưới khóa lịch nên tự tải lại khi booking thay đổi. */
export const useAvailability = (checkIn: string, checkOut: string, propertyId: string | undefined, enabled: boolean) =>
  useQuery({
    enabled,
    staleTime: 20_000,
    // Giữ kết quả cũ (làm mờ) trong lúc đổi ngày để danh sách không nhấp nháy.
    placeholderData: keepPreviousData,
    queryKey: [...keys.calendar, 'availability', checkIn, checkOut, propertyId ?? ''],
    queryFn: ({ signal }) => api<AvailabilityResponse>('/calendar/availability', { query: { checkIn, checkOut, propertyId }, signal }),
  });

export function useCalendar(from: string, to: string, propertyId?: string) {
  const client = useQueryClient();
  const calendar = useQuery({
    ...bookingSync,
    staleTime: 20_000,
    queryKey: [...keys.calendar, from, to, propertyId ?? ''],
    queryFn: ({ signal }) => api<CalendarResponse>('/calendar', { query: { from, to, propertyId }, signal }),
  });
  const { data, dataUpdatedAt, isSuccess } = calendar;
  useEffect(() => {
    // Lịch lọc một tòa không đại diện cho tất cả phòng được phép đặt.
    if (propertyId || !isSuccess || !data || calendar.isStale) return;
    const cached = client.getQueryState(keys.roomOptions);
    if (!cached || cached.dataUpdatedAt < dataUpdatedAt) {
      client.setQueryData(keys.roomOptions, data.properties, { updatedAt: dataUpdatedAt });
    }
  }, [client, propertyId, data, dataUpdatedAt, isSuccess, calendar.isStale]);
  return calendar;
}

export const useRoomOptions = () =>
  useQuery({
    queryKey: keys.roomOptions,
    staleTime: catalogTime,
    queryFn: () => api<CalendarProperty[]>('/calendar/rooms'),
  });

export const useGuests = (status: GuestQuery['status'], today: string) =>
  useQuery({
    ...bookingSync,
    queryKey: [...keys.bookingLists, 'guests', status, today],
    queryFn: ({ signal }) => api<GuestStay[]>('/bookings/guests', { query: { status }, signal }),
  });

export const useLeases = () =>
  useQuery({
    ...bookingSync,
    queryKey: keys.leases,
    queryFn: ({ signal }) => api<LeaseSummary[]>('/leases', { signal }),
  });

export const useLease = (id: string) =>
  useQuery({
    ...bookingSync,
    queryKey: keys.lease(id),
    queryFn: ({ signal }) => api<LeaseDetail>(`/leases/${id}`, { signal }),
  });

export const useLeasePayments = (month: string, propertyId: string) =>
  useQuery({
    ...bookingSync,
    queryKey: [...keys.leasePayments, month, propertyId],
    queryFn: ({ signal }) => api<LeasePayment[]>('/leases/payments', { query: { month, propertyId }, signal }),
  });

export const usePaymentOptions = (propertyId: string) =>
  useQuery({
    queryKey: keys.paymentOptions(propertyId), enabled: !!propertyId,
    queryFn: ({ signal }) => api<PaymentOption[]>(`/leases/payment-options/${propertyId}`, { signal }),
  });

export function useSavePaymentOption(propertyId: string) {
  const client = useQueryClient();
  const path = `/leases/payment-options/${propertyId}`;
  return useActionMutation({
    mutationFn: async (input: PaymentOptionInput | { remove: string }) => {
      if ('remove' in input) await api(`${path}/${input.remove}`, { method: 'DELETE' });
      else await api(path, { method: 'POST', body: input });
    },
    onSuccess: () => client.invalidateQueries({ queryKey: keys.paymentOptions(propertyId) }),
  });
}

export function useSaveLease() {
  const client = useQueryClient();
  return useActionMutation({
    mutationFn: (input: { id: string; body: LeaseChange } | { id?: undefined; body: LeaseInput }) =>
      api<{ id: string }>(input.id ? `/leases/${input.id}` : '/leases', {
        method: input.id ? 'PATCH' : 'POST', body: input.body,
      }),
    onSuccess: async ({ id }, { body }) => {
      const cancelled = 'action' in body && body.action === 'cancel';
      const affected = [keys.calendar, keys.reports, keys.bookingLists, keys.history(id), ...(cancelled ? [keys.deleted] : [])];
      await Promise.all([
        ...affected.map((queryKey) => client.invalidateQueries({ queryKey })),
        client.invalidateQueries({ queryKey: keys.leases, exact: true }),
        client.invalidateQueries({ queryKey: keys.leasePayments }),
        ...[keys.booking(id), keys.lease(id)].map((queryKey) =>
          client.invalidateQueries({ queryKey, refetchType: cancelled ? 'none' : 'active' })),
      ]);
    },
  });
}

export const useBookings = (query: {
  from: string;
  to: string;
  propertyId?: string;
  channelId?: string;
  q?: string;
}, enabled = true) =>
  useQuery({
    ...bookingSync,
    enabled,
    staleTime: BOOKING_INTERVAL,
    queryKey: [...keys.bookingLists, query],
    queryFn: ({ signal }) => api<Booking[]>('/bookings', { query, signal }),
  });

export const useBooking = (id: string | null) =>
  useQuery({
    queryKey: keys.booking(id),
    queryFn: ({ signal }) => api<BookingDetail>(`/bookings/${id}`, { signal }),
    enabled: !!id,
    staleTime: 15_000,
    gcTime: 15_000,
    ...bookingSync,
  });

export function useBookingReceipt(requestId: string | null) {
  return useQuery({
    queryKey: keys.receipt(requestId),
    ...resumeSync,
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
    queryKey: keys.history(id),
    queryFn: () => api<AuditLogEntry[]>(`/bookings/${id}/history`),
    enabled: !!id && enabled,
  });

export const useDeletedBookings = () =>
  useQuery({
    queryKey: keys.deleted,
    queryFn: () => api<DeletedBooking[]>('/bookings/deleted', { query: { limit: 200 } }),
  });

/** `keepPrevious`: giữ số liệu kỳ cũ (làm mờ) trong lúc tải kỳ mới. */
export const useRevenue = (from: string, to: string, propertyId?: string, keepPrevious = false) =>
  useQuery({
    staleTime: 2 * 60_000,
    placeholderData: keepPrevious ? keepPreviousData : undefined,
    queryKey: [...keys.reports, 'revenue', from, to, propertyId ?? ''],
    queryFn: () => api<RevenueReport>('/reports/revenue', { query: { from, to, propertyId } }),
  });

export function useToday(today: string, propertyId?: string) {
  return useQuery({
    queryKey: [...keys.today, today, propertyId ?? ''],
    queryFn: () => api<TodaySummary>('/reports/today', { query: { propertyId } }),
    ...bookingSync,
    staleTime: BOOKING_INTERVAL,
  });
}

export const useConflicts = (enabled: boolean) =>
  useQuery({
    enabled,
    queryKey: keys.conflicts,
    queryFn: () => api<SyncConflict[]>('/sync-conflicts'),
    refetchInterval: 60_000,
  });

type BookingChange =
  | { kind: 'save' | 'restore' | 'closure'; booking: BookingDetail }
  | { kind: 'delete' | 'receipt'; id: string };

/** Chỉ cập nhật chi tiết đang có trong phiên và các màn hình bị ảnh hưởng. */
export async function refreshBookingViews(client: QueryClient, change: BookingChange) {
  const id = 'booking' in change ? change.booking.id : change.id;
  const detail = { queryKey: keys.booking(id), exact: true };
  if ('booking' in change) {
    // Hủy lần đọc đang chạy để nó không ghi đè phản hồi mới hơn của thao tác lưu.
    await client.cancelQueries(detail);
    client.setQueriesData<BookingDetail>(detail, (current) =>
      current && current.version <= change.booking.version ? change.booking : current,
    );
  } else {
    // Đã xóa hoặc chỉ có biên nhận nên không dùng lại chi tiết cũ khi mở lại.
    client.removeQueries(detail);
  }

  const refresh = [
    client.invalidateQueries({ queryKey: keys.calendar }),
    client.invalidateQueries({ queryKey: keys.history(id) }),
  ];
  if (change.kind === 'closure') {
    refresh.push(client.invalidateQueries({ queryKey: keys.today }));
  } else {
    refresh.push(
      client.invalidateQueries({ queryKey: keys.bookingLists }),
      client.invalidateQueries({ queryKey: keys.reports }),
    );
    if (change.kind === 'delete' || change.kind === 'restore') {
      refresh.push(client.invalidateQueries({ queryKey: keys.deleted }));
      if (change.kind === 'restore' && change.booking.kind === 'monthly') {
        refresh.push(client.invalidateQueries({ queryKey: keys.leases }));
      }
    }
  }
  await Promise.all(refresh);
}

export function useInvalidateBookingViews() {
  const client = useQueryClient();
  return useCallback((change: BookingChange) => refreshBookingViews(client, change), [client]);
}

export function useSaveBooking() {
  const invalidate = useInvalidateBookingViews();
  return useActionMutation({
    mutationFn: (args: { id?: string; data: BookingInput | BookingUpdate }) =>
      args.id
        ? api<BookingDetail>(`/bookings/${args.id}`, { method: 'PATCH', body: args.data })
        : api<BookingDetail>('/bookings', { method: 'POST', body: args.data }),
    onSuccess: (booking) => { void invalidate({ kind: 'save', booking }); },
  });
}

export function useDeleteBooking() {
  const invalidate = useInvalidateBookingViews();
  return useActionMutation({
    mutationFn: (args: { id: string; reason?: string }) =>
      api<void>(`/bookings/${args.id}`, { method: 'DELETE', body: { reason: args.reason } }),
    onSuccess: (_, { id }) => invalidate({ kind: 'delete', id }),
  });
}

export function useRestoreBooking() {
  const invalidate = useInvalidateBookingViews();
  return useActionMutation({
    mutationFn: (id: string) => api<BookingDetail>(`/bookings/${id}/restore`, { method: 'POST' }),
    onSuccess: (booking) => invalidate({ kind: 'restore', booking }),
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
    onSuccess: (booking) => invalidate({ kind: 'closure', booking }),
  });
}

export function useResolveConflict() {
  const client = useQueryClient();
  return useActionMutation({
    mutationFn: (id: string) => api<void>(`/sync-conflicts/${id}/resolve`, { method: 'POST' }),
    onSuccess: () => Promise.all([
      client.invalidateQueries({ queryKey: keys.conflicts }),
      client.invalidateQueries({ queryKey: keys.calendar }),
      client.invalidateQueries({ queryKey: keys.today }),
    ]),
  });
}
