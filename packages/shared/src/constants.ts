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
  daily: 'Chỉ thuê ngày',
  monthly: 'Chỉ thuê tháng',
  flexible: 'Thuê ngày và tháng',
};

/** Mô hình kinh doanh của tòa. Chỉ dùng để gợi ý tính năng mặc định; chủ vẫn bật/tắt từng tính năng. */
export const PROPERTY_TYPES = ['apartment', 'homestay', 'hotel', 'boarding_house', 'hourly_homestay'] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];
export const PROPERTY_TYPE_LABELS: Record<PropertyType, string> = {
  apartment: 'Căn hộ dịch vụ',
  homestay: 'Homestay',
  hotel: 'Khách sạn',
  boarding_house: 'Nhà trọ',
  hourly_homestay: 'Homestay theo giờ',
};

/**
 * Tính năng bật theo từng tòa. Tòa phải bật ít nhất thuê ngày hoặc thuê tháng.
 * Thuê giờ đi kèm thuê ngày: dùng chung các phòng nhận thuê ngày.
 */
export const PROPERTY_FEATURES = ['daily', 'monthly', 'hourly'] as const;
export type PropertyFeature = (typeof PROPERTY_FEATURES)[number];
export const PROPERTY_FEATURE_LABELS: Record<PropertyFeature, { label: string; hint: string }> = {
  daily: { label: 'Thuê ngày', hint: 'Khách lẻ theo đêm, booking từ OTA và khách trực tiếp' },
  monthly: { label: 'Thuê tháng', hint: 'Hợp đồng, chốt điện nước, hóa đơn và thu tiền theo kỳ' },
  hourly: { label: 'Thuê giờ', hint: 'Combo theo giờ hoặc qua đêm do chủ tự đặt, dùng chung phòng thuê ngày' },
};
export const DEFAULT_PROPERTY_FEATURES: Record<PropertyType, readonly PropertyFeature[]> = {
  apartment: ['daily', 'monthly'],
  homestay: ['daily'],
  hotel: ['daily'],
  boarding_house: ['monthly'],
  hourly_homestay: ['daily', 'hourly'],
};

/** Tối đa số combo thuê giờ mỗi tòa. */
export const MAX_HOURLY_COMBOS = 20;
/** Một lượt thuê giờ dài tối đa 24 giờ; ở lâu hơn thì tạo booking theo đêm. */
export const MAX_HOURLY_MINUTES = 24 * 60;
/** Lượt thuê giờ ngắn nhất. */
export const MIN_HOURLY_MINUTES = 15;
/** Thời gian dọn phòng mặc định giữa hai lượt (phút) và mức tối đa. */
export const DEFAULT_TURNOVER_MINUTES = 30;
export const MAX_TURNOVER_MINUTES = 240;

/** Khoản phí khác của hợp đồng thuê tháng (gửi xe, internet, rác…): cố định mỗi phòng, theo người hoặc theo số lượng. */
export const LEASE_FEE_BASES = ['room', 'person', 'unit'] as const;
export type LeaseFeeBasis = (typeof LEASE_FEE_BASES)[number];
export const LEASE_FEE_BASIS_LABELS: Record<LeaseFeeBasis, string> = {
  room: 'Theo phòng',
  person: 'Theo người',
  unit: 'Theo số lượng',
};
export const MAX_LEASE_FEES = 10;

/** Cách tính tiền nước: cố định mỗi phòng, theo người, hoặc theo đồng hồ (m³) như điện. */
export const WATER_MODES = ['room', 'person', 'meter'] as const;
export type WaterMode = (typeof WATER_MODES)[number];
export const WATER_MODE_LABELS: Record<WaterMode, string> = {
  room: 'Theo phòng',
  person: 'Theo người',
  meter: 'Theo đồng hồ (m³)',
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

// ---------- Gói dịch vụ ----------

/** Sau ngày hết hạn, khách hàng còn dùng bình thường chừng này ngày rồi mới chuyển sang chỉ xem. */
export const SUBSCRIPTION_GRACE_DAYS = 7;
/** Bắt đầu nhắc gia hạn từ chừng này ngày trước ngày hết hạn. */
export const SUBSCRIPTION_WARNING_DAYS = 14;
export const DEFAULT_TRIAL_DAYS = 14;

/** Các lần thay đổi gói: dùng thử, gia hạn có thu tiền, điều chỉnh tay (đổi gói, đổi hạn). */
export const SUBSCRIPTION_KINDS = ['trial', 'renewal', 'adjustment'] as const;
export type SubscriptionKind = (typeof SUBSCRIPTION_KINDS)[number];
export const SUBSCRIPTION_KIND_LABELS: Record<SubscriptionKind, string> = {
  trial: 'Dùng thử',
  renewal: 'Gia hạn',
  adjustment: 'Điều chỉnh',
};

export type SubscriptionStatus = 'active' | 'trial' | 'expiring' | 'grace' | 'read_only';
export const SUBSCRIPTION_STATUS_LABELS: Record<SubscriptionStatus, string> = {
  active: 'Đang dùng',
  trial: 'Dùng thử',
  expiring: 'Sắp hết hạn',
  grace: 'Quá hạn',
  read_only: 'Chỉ xem',
};

/** Các giới hạn của gói. null là không giới hạn. */
export const PLAN_LIMITS = ['properties', 'rooms', 'users'] as const;
export type PlanLimit = (typeof PLAN_LIMITS)[number];
export const PLAN_LIMIT_LABELS: Record<PlanLimit, string> = {
  properties: 'tòa',
  rooms: 'phòng đang bán',
  users: 'tài khoản đang hoạt động',
};

/** Phiên hỗ trợ (quản trị hệ thống đăng nhập thay) hết hạn sau bao nhiêu phút. */
export const SUPPORT_SESSION_MINUTES = 60;
