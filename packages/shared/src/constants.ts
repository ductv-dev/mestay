export const DEFAULT_TIMEZONE = 'Asia/Ho_Chi_Minh';
export const DEFAULT_CURRENCY = 'VND';

/** Vai trò người dùng. super_admin quản trị toàn hệ thống, các vai trò còn lại thuộc một chủ đầu tư (tenant). */
export const ROLES = ['super_admin', 'owner', 'manager', 'staff'] as const;
export type Role = (typeof ROLES)[number];
export const TENANT_ROLES = ['owner', 'manager', 'staff'] as const;
export type TenantRole = (typeof TENANT_ROLES)[number];

/** Kênh bán (OTA) có thể đồng bộ qua iCal. */
export const CHANNELS = ['airbnb', 'booking', 'agoda', 'other'] as const;
export type Channel = (typeof CHANNELS)[number];

/** Nguồn của một booking: đặt trực tiếp hoặc từ một kênh. */
export const BOOKING_SOURCES = ['direct', 'airbnb', 'booking', 'agoda', 'other'] as const;
export type BookingSource = (typeof BOOKING_SOURCES)[number];

export const BOOKING_STATUSES = ['confirmed', 'checked_in', 'checked_out', 'cancelled'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** reservation = khách đặt thật, block = khóa phòng (bảo trì, chủ dùng, OTA chặn ngày). */
export const BOOKING_KINDS = ['reservation', 'block'] as const;
export type BookingKind = (typeof BOOKING_KINDS)[number];

export const ICAL_FEED_STATUSES = ['never', 'ok', 'error'] as const;
export type IcalFeedStatus = (typeof ICAL_FEED_STATUSES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: 'Quản trị hệ thống',
  owner: 'Chủ đầu tư',
  manager: 'Quản lý tòa',
  staff: 'Lễ tân',
};

export const SOURCE_LABELS: Record<BookingSource, string> = {
  direct: 'Trực tiếp',
  airbnb: 'Airbnb',
  booking: 'Booking.com',
  agoda: 'Agoda',
  other: 'Khác',
};

export const STATUS_LABELS: Record<BookingStatus, string> = {
  confirmed: 'Đã xác nhận',
  checked_in: 'Đang ở',
  checked_out: 'Đã trả phòng',
  cancelled: 'Đã hủy',
};

export const KIND_LABELS: Record<BookingKind, string> = {
  reservation: 'Đặt phòng',
  block: 'Khóa phòng',
};
