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

/** reservation = khách đặt thật, block = khóa phòng (bảo trì, chủ dùng, OTA chặn ngày). */
export const BOOKING_KINDS = ['reservation', 'block', 'monthly'] as const;
export type BookingKind = (typeof BOOKING_KINDS)[number];

export const RENTAL_MODES = ['daily', 'monthly', 'flexible'] as const;
export const INVOICE_LANGUAGES = ['vi', 'ru', 'en', 'zh', 'ko'] as const;
export type InvoiceLanguage = (typeof INVOICE_LANGUAGES)[number];
export const PAYMENT_METHODS = ['cash', 'transfer', 'card', 'wallet', 'other'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: 'Tiền mặt', transfer: 'Chuyển khoản', card: 'Thẻ', wallet: 'Ví điện tử', other: 'Khác',
};
export type RentalMode = (typeof RENTAL_MODES)[number];
export const RENTAL_LABELS: Record<RentalMode, string> = {
  daily: 'Theo ngày',
  monthly: 'Theo tháng',
  flexible: 'Ngày và tháng',
};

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

export const KIND_LABELS: Record<BookingKind, string> = {
  reservation: 'Đặt phòng',
  block: 'Khóa phòng',
  monthly: 'Thuê tháng',
};

export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  create: 'Tạo',
  update: 'Sửa',
  delete: 'Xóa',
  restore: 'Khôi phục',
};
