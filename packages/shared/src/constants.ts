export const DEFAULT_TIMEZONE = 'Asia/Ho_Chi_Minh';
export const DEFAULT_CURRENCY = 'VND';

/** Vai trò người dùng. super_admin quản trị toàn hệ thống, các vai trò còn lại thuộc một chủ đầu tư (tenant). */
export const ROLES = ['super_admin', 'owner', 'manager', 'staff'] as const;
export type Role = (typeof ROLES)[number];
export const TENANT_ROLES = ['owner', 'manager', 'staff'] as const;
export type TenantRole = (typeof TENANT_ROLES)[number];

/** Quyền trên một tòa được gán: edit = vận hành, view = chỉ xem lịch. */
export const PROPERTY_ACCESS = ['edit', 'view'] as const;
export type PropertyAccess = (typeof PROPERTY_ACCESS)[number];

/**
 * Trạng thái booking.
 * tentative = giữ chỗ (vẫn chiếm phòng); cancelled, no_show và booking đã xóa không chiếm phòng.
 */
export const BOOKING_STATUSES = [
  'tentative',
  'confirmed',
  'checked_in',
  'checked_out',
  'cancelled',
  'no_show',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];
/** Trạng thái không chiếm phòng. */
export const RELEASED_STATUSES = ['cancelled', 'no_show'] as const satisfies readonly BookingStatus[];

/** reservation = khách đặt thật, block = khóa phòng (bảo trì, chủ dùng, OTA chặn ngày). */
export const BOOKING_KINDS = ['reservation', 'block'] as const;
export type BookingKind = (typeof BOOKING_KINDS)[number];

/** Cách nhân viên nhập tiền: theo tổng tiền hoặc theo giá mỗi đêm. */
export const RATE_MODES = ['total', 'per_night'] as const;
export type RateMode = (typeof RATE_MODES)[number];

export const ICAL_FEED_STATUSES = ['never', 'ok', 'error'] as const;
export type IcalFeedStatus = (typeof ICAL_FEED_STATUSES)[number];

/**
 * Bộ icon kênh bán có sẵn ở giao diện. Quản trị hệ thống chọn một mã khi tạo kênh;
 * database chỉ lưu mã (sales_channels.icon_key).
 */
export const CHANNEL_ICON_KEYS = [
  'airbnb',
  'booking',
  'agoda',
  'traveloka',
  'tripcom',
  'expedia',
  'direct',
  'phone',
  'facebook',
  'zalo',
  'tiktok',
  'instagram',
  'google',
  'agent',
  'other',
] as const;
export type ChannelIconKey = (typeof CHANNEL_ICON_KEYS)[number];

/** Kênh được bật sẵn cho khách hàng mới. */
export const DEFAULT_TENANT_CHANNEL_CODES = ['airbnb', 'booking', 'agoda', 'direct'] as const;

export const AUDIT_ACTIONS = [
  'create',
  'update',
  'cancel',
  'delete',
  'restore',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: 'Quản trị hệ thống',
  owner: 'Chủ đầu tư',
  manager: 'Quản lý tòa',
  staff: 'Lễ tân',
};

export const STATUS_LABELS: Record<BookingStatus, string> = {
  tentative: 'Giữ chỗ',
  confirmed: 'Đã xác nhận',
  checked_in: 'Đang ở',
  checked_out: 'Đã trả phòng',
  cancelled: 'Đã hủy',
  no_show: 'Không đến',
};

export const KIND_LABELS: Record<BookingKind, string> = {
  reservation: 'Đặt phòng',
  block: 'Khóa phòng',
};

export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  create: 'Tạo',
  update: 'Sửa',
  cancel: 'Hủy',
  delete: 'Xóa',
  restore: 'Khôi phục',
};
