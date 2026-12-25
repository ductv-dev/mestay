import {
  BOOKING_KINDS,
  ICAL_FEED_STATUSES,
  INVOICE_LANGUAGES,
  PAYMENT_METHODS,
  PROPERTY_ACCESS,
  PROPERTY_FEATURES,
  PROPERTY_TYPES,
  RATE_MODES,
  RENTAL_MODES,
  ROLES,
  SUBSCRIPTION_KINDS,
  type CheckoutFees,
  type CheckoutExtras,
  type HourlyCombo,
  type ImageUpload,
  type LeaseContact,
  type LeaseDefaults,
  type LeaseFee,
  type InvoiceHeader,
  type LeaseCollection,
  type Installment,
  type PaymentOptionInput,
  type Resident,
} from '@mestay/shared';
import { relations, sql, type AnyColumn } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  index,
  inet,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/*
 * Cấu trúc dữ liệu nhiều khách hàng (multi-tenant), thiết kế v2 (docs/db-design.md):
 *   tenant (chủ đầu tư, ví dụ NM Home) → property (tòa) → room (phòng) → booking
 *   sales_channels: danh mục kênh bán dùng chung, do quản trị hệ thống cấu hình.
 * Mọi bảng nghiệp vụ đều có tenant_id để tách dữ liệu giữa các khách hàng.
 */

export const roleEnum = pgEnum('user_role', ROLES);
export const propertyAccessEnum = pgEnum('property_access', PROPERTY_ACCESS);
export const bookingKindEnum = pgEnum('booking_kind', BOOKING_KINDS);
export const rentalModeEnum = pgEnum('rental_mode', RENTAL_MODES);
export const propertyTypeEnum = pgEnum('property_type', PROPERTY_TYPES);
export const propertyFeatureEnum = pgEnum('property_feature', PROPERTY_FEATURES);
export const invoiceLanguageEnum = pgEnum('invoice_language', INVOICE_LANGUAGES);
export const paymentMethodEnum = pgEnum('payment_method', PAYMENT_METHODS);
export const rateModeEnum = pgEnum('rate_mode', RATE_MODES);
export const icalFeedStatusEnum = pgEnum('ical_feed_status', ICAL_FEED_STATUSES);
export const subscriptionKindEnum = pgEnum('subscription_kind', SUBSCRIPTION_KINDS);

// Tiền lưu dạng numeric(14,0) (VND không có số lẻ), đọc ra là number.
const money = (name: string) => numeric(name, { precision: 14, scale: 0, mode: 'number' });

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
/**
 * Giờ địa phương của tòa (không múi giờ, như ngày lưu trú): 'YYYY-MM-DD HH:mm:ss'. Dùng cho giờ chiếm phòng của booking.
 * Giá trị mặc định chỉ để thỏa kiểu khi insert: trigger `check_booking_room_exists` luôn tính lại cho booking theo đêm.
 */
const localTime = (name: string) =>
  timestamp(name, { mode: 'string' }).notNull().$defaultFn(() => '2000-01-01 00:00:00');

const timestamps = {
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at')
    .notNull()
    .defaultNow()
    .$onUpdate(() => sql`now()`),
};

/** Trường thông tin tự do: [{ label, value }]. */
export interface ExtraInfoItem {
  label: string;
  value: string;
}
const extraInfo = () =>
  jsonb('extra_info').$type<ExtraInfoItem[]>().notNull().default(sql`'[]'::jsonb`);

// ---------- Tenant, người dùng, đăng nhập ----------

/** Gói dịch vụ do quản trị hệ thống tạo. Giới hạn null là không giới hạn. */
export const plans = pgTable(
  'plans',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    description: text('description'),
    priceMonthly: money('price_monthly').notNull().default(0),
    /** Giá mỗi tháng khi trả trước 12 tháng; null là chỉ bán theo tháng. */
    priceYearlyMonthly: money('price_yearly_monthly'),
    maxProperties: integer('max_properties'),
    maxRooms: integer('max_rooms'),
    maxUsers: integer('max_users'),
    /** false: ngừng bán, khách đang dùng vẫn giữ. */
    isActive: boolean('is_active').notNull().default(true),
    /** Hiện trên trang Báo giá của landing. Chỉ có tác dụng khi gói đang bán. */
    showOnLanding: boolean('show_on_landing').notNull().default(false),
    /** Gói đề xuất, làm nổi bật trên landing. Nhiều nhất một gói (index duy nhất có điều kiện). */
    isFeatured: boolean('is_featured').notNull().default(false),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('plans_name_unique').on(sql`lower(${t.name})`),
    check('plans_price_check', sql`${t.priceMonthly} >= 0`),
    check('plans_yearly_price_check', sql`${t.priceYearlyMonthly} is null or ${t.priceYearlyMonthly} between 0 and ${t.priceMonthly}`),
    uniqueIndex('plans_featured_unique').on(t.isFeatured).where(sql`${t.isFeatured}`),
    check('plans_limits_check', sql`coalesce(${t.maxProperties}, 1) > 0 and coalesce(${t.maxRooms}, 1) > 0 and coalesce(${t.maxUsers}, 1) > 0`),
  ],
);

export const tenants = pgTable('tenants', {
  homePending: boolean('home_pending').notNull().default(false),
  phone: text('phone'),
  email: text('email'),
  address: text('address'),
  logoId: uuid('logo_id'),
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  isActive: boolean('is_active').notNull().default(true),
  /** Lý do tạm ngưng, hiện cho quản trị hệ thống. */
  suspendedReason: text('suspended_reason'),
  planId: uuid('plan_id').notNull().references(() => plans.id),
  /** Ngày cuối được dùng, tính đến hết ngày giờ Việt Nam. null là không hết hạn. */
  expiresOn: date('expires_on', { mode: 'string' }),
  isTrial: boolean('is_trial').notNull().default(false),
  settings: jsonb('settings').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  ...timestamps,
}, (t) => [
  index('tenants_plan_idx').on(t.planId),
  check('tenants_trial_expiry', sql`not ${t.isTrial} or ${t.expiresOn} is not null`),
]);

/** Lịch sử gói của khách hàng: dùng thử, gia hạn có thu tiền, điều chỉnh. Ghi sai thì hủy, không xóa. */
export const tenantSubscriptions = pgTable(
  'tenant_subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    planId: uuid('plan_id').notNull().references(() => plans.id),
    kind: subscriptionKindEnum('kind').notNull(),
    startsOn: date('starts_on', { mode: 'string' }),
    /** Ngày hết hạn sau lần thay đổi này. null là không hết hạn. */
    endsOn: date('ends_on', { mode: 'string' }),
    months: smallint('months'),
    amount: money('amount').notNull().default(0),
    method: paymentMethodEnum('method'),
    paidOn: date('paid_on', { mode: 'string' }),
    note: text('note'),
    createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdByName: text('created_by_name').notNull(),
    createdAt: ts('created_at').notNull().defaultNow(),
    voidedAt: ts('voided_at'),
    voidedByName: text('voided_by_name'),
    voidReason: text('void_reason'),
  },
  (t) => [
    index('tenant_subscriptions_tenant_idx').on(t.tenantId, t.createdAt),
    index('tenant_subscriptions_paid_idx').on(t.paidOn).where(sql`${t.kind} = 'renewal' and ${t.voidedAt} is null`),
    check('tenant_subscriptions_amount_check', sql`${t.amount} >= 0`),
    check('tenant_subscriptions_renewal_check',
      sql`${t.kind} <> 'renewal' or (${t.months} > 0 and ${t.paidOn} is not null and ${t.method} is not null and ${t.startsOn} is not null and ${t.endsOn} is not null)`),
    check('tenant_subscriptions_void_check', sql`(${t.voidedAt} is null) = (${t.voidReason} is null)`),
  ],
);

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // null với super_admin (quản trị toàn hệ thống)
    tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    fullName: text('full_name').notNull(),
    phone: text('phone'),
    role: roleEnum('role').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    deletedAt: ts('deleted_at'),
    sessionVersion: integer('session_version').notNull().default(0),
    failedLoginCount: integer('failed_login_count').notNull().default(0),
    lockedUntil: ts('locked_until'),
    /** Token phát hành trước thời điểm này bị từ chối (đổi mật khẩu = đăng xuất mọi nơi). */
    passwordChangedAt: ts('password_changed_at'),
    lastLoginAt: ts('last_login_at'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('users_email_unique').on(sql`lower(${t.email})`).where(sql`${t.deletedAt} is null`),
    check('users_deleted_inactive', sql`${t.deletedAt} is null or not ${t.isActive}`),
    index('users_tenant_idx').on(t.tenantId),
    check(
      'users_tenant_role_check',
      sql`(${t.role} = 'super_admin' and ${t.tenantId} is null) or (${t.role} <> 'super_admin' and ${t.tenantId} is not null)`,
    ),
  ],
);

/** Mỗi lần đăng nhập có một phiên riêng. Chỉ lưu mã băm của JWT. */
export const authSessions = pgTable(
  'auth_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    userAgent: text('user_agent'),
    ip: inet('ip'),
    createdAt: ts('created_at').notNull().defaultNow(),
    lastUsedAt: ts('last_used_at').notNull().defaultNow(),
    expiresAt: ts('expires_at').notNull(),
    revokedAt: ts('revoked_at'),
    /** Phiên hỗ trợ: quản trị hệ thống đăng nhập thay người dùng này. Xóa quản trị viên thì phiên mất theo. */
    impersonatorId: uuid('impersonator_id').references(() => users.id, { onDelete: 'cascade' }),
    supportReason: text('support_reason'),
  },
  (t) => [
    index('auth_sessions_user_idx').on(t.userId),
    check('auth_sessions_support_reason', sql`${t.impersonatorId} is null or ${t.supportReason} is not null`),
  ],
);

/** Lịch sử đăng nhập, dùng để khóa khi sai nhiều lần và tra cứu bảo mật. */
export const loginAttempts = pgTable(
  'login_attempts',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    email: text('email').notNull(),
    ip: inet('ip'),
    userAgent: text('user_agent'),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    success: boolean('success').notNull(),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [
    index('login_attempts_email_idx').on(t.email, t.createdAt),
    index('login_attempts_ip_idx').on(t.ip, t.createdAt),
    index('login_attempts_user_idx').on(t.userId, t.id),
  ],
);

// ---------- Kênh bán ----------

/** Danh mục kênh bán dùng chung cho mọi khách hàng, chỉ quản trị hệ thống sửa. */
export const salesChannels = pgTable('sales_channels', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** Mã cố định (airbnb, booking…), không đổi sau khi tạo. */
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  /** Mã icon có sẵn ở giao diện (CHANNEL_ICON_KEYS). */
  iconKey: text('icon_key').notNull(),
  /** Màu thanh booking trên lịch, dạng #RRGGBB. */
  color: text('color').notNull(),
  /** Kênh OTA: có mã đặt phòng và cần khóa lịch trên các kênh khác. */
  isOta: boolean('is_ota').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps,
});

/** Kênh mỗi khách hàng đang dùng. */
export const tenantChannels = pgTable(
  'tenant_channels',
  {
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    channelId: uuid('channel_id')
      .notNull()
      .references(() => salesChannels.id, { onDelete: 'cascade' }),
    isEnabled: boolean('is_enabled').notNull().default(true),
    /** P2: tỷ lệ hoa hồng (%). */
    commissionRate: numeric('commission_rate', { precision: 5, scale: 2, mode: 'number' }),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.channelId] })],
);

// ---------- Tòa và phòng ----------

export const properties = pgTable(
  'properties',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** Mô hình kinh doanh: gợi ý tính năng mặc định khi tạo hoặc đổi mô hình. */
    businessType: propertyTypeEnum('business_type').notNull().default('apartment'),
    /**
     * Tính năng tòa đang bật. Thuê ngày/thuê tháng được trigger check_booking_room_exists kiểm tra
     * khi tạo, khôi phục hoặc chuyển phòng (migration 0021).
     */
    features: propertyFeatureEnum('features').array().notNull().default(sql`'{daily,monthly}'::property_feature[]`),
    /** Tên biển hiệu cho khách. */
    signName: text('sign_name'),
    purpose: text('purpose'),
    address: text('address'),
    city: text('city').notNull().default('Đà Nẵng'),
    mapUrl: text('map_url'),
    phone: text('phone'),
    checkInTime: time('check_in_time').notNull().default('14:00'),
    checkOutTime: time('check_out_time').notNull().default('12:00'),
    gateCode: text('gate_code'),
    lobbyWifiName: text('lobby_wifi_name'),
    lobbyWifiPassword: text('lobby_wifi_password'),
    parkingNote: text('parking_note'),
    deletedAt: ts('deleted_at'),
    notes: text('notes'),
    extraInfo: extraInfo(),
    /** Đơn giá thuê tháng mặc định (không gồm tiền phòng), điền sẵn khi tạo hợp đồng. null = chưa đặt. */
    leaseDefaults: jsonb('lease_defaults').$type<LeaseDefaults>(),
    /** Phút dọn phòng sau mỗi lượt; trigger chép vào booking lúc ghi lịch (migration 0023). */
    turnoverMinutes: smallint('turnover_minutes').notNull().default(30),
    /** Combo thuê giờ chủ tự đặt (hourlyComboSchema). */
    hourlyCombos: jsonb('hourly_combos').$type<HourlyCombo[]>().notNull().default(sql`'[]'::jsonb`),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    ...timestamps,
  },
  (t) => [
    index('properties_tenant_idx').on(t.tenantId),
    uniqueIndex('properties_tenant_name_unique').on(t.tenantId, t.name).where(sql`${t.deletedAt} is null`),
    check('properties_deleted_inactive', sql`${t.deletedAt} is null or not ${t.isActive}`),
    check('properties_rental_check', sql`${t.features} && '{daily,monthly}'::property_feature[]`),
    // So sánh dạng text: giá trị enum mới thêm chưa dùng được trong cùng transaction migration.
    check('properties_hourly_check', sql`not ('hourly' = any(${t.features}::text[])) or 'daily' = any(${t.features}::text[])`),
    check('properties_turnover_check', sql`${t.turnoverMinutes} between 0 and 240`),
  ],
);

/** Quản lý tòa / lễ tân chỉ thấy các tòa được gán. Chủ đầu tư thấy tất cả. */
export const userPropertyAccess = pgTable(
  'user_property_access',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    propertyId: uuid('property_id')
      .notNull()
      .references(() => properties.id, { onDelete: 'cascade' }),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    access: propertyAccessEnum('access').notNull().default('edit'),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.propertyId] })],
);

export const rooms = pgTable(
  'rooms',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    propertyId: uuid('property_id')
      .notNull()
      .references(() => properties.id, { onDelete: 'cascade' }),
    /** Số phòng (104, 105…). */
    name: text('name').notNull(),
    floor: smallint('floor'),
    capacity: smallint('capacity'),
    basePrice: money('base_price'),
    /** Chỉ có tác dụng khi tòa bật cả thuê ngày và thuê tháng (effectiveRentalMode). */
    rentalMode: rentalModeEnum('rental_mode').notNull().default('flexible'),
    wifiName: text('wifi_name'),
    wifiPassword: text('wifi_password'),
    /** Mã hộp khóa hoặc khóa cửa. */
    doorCode: text('door_code'),
    washerFloor: smallint('washer_floor'),
    dryerFloor: smallint('dryer_floor'),
    notes: text('notes'),
    extraInfo: extraInfo(),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    deletedAt: ts('deleted_at'),
    /** Token bí mật trong link iCal xuất cho OTA. Đổi token = vô hiệu link cũ. */
    icalExportToken: text('ical_export_token')
      .notNull()
      .unique()
      .default(sql`replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')`),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('rooms_live_property_name_unique').on(t.propertyId, t.name).where(sql`${t.deletedAt} is null`),
    check('rooms_deleted_inactive', sql`${t.deletedAt} is null or not ${t.isActive}`),
    index('rooms_tenant_idx').on(t.tenantId),
    check('rooms_base_price_check', sql`${t.basePrice} is null or ${t.basePrice} >= 0`),
  ],
);

/** Phòng đang bán trên kênh nào: dùng để nhắc khóa lịch trên các kênh khác. */
export const roomChannelListings = pgTable(
  'room_channel_listings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    roomId: uuid('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    channelId: uuid('channel_id')
      .notNull()
      .references(() => salesChannels.id, { onDelete: 'cascade' }),
    /** Mã hoặc link listing để bấm mở nhanh. */
    listingRef: text('listing_ref'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('room_channel_listings_unique').on(t.roomId, t.channelId)],
);

// ---------- iCal (viết sẵn, đang tắt) ----------

/** Link iCal của OTA cho từng phòng. Hệ thống kéo về định kỳ để chặn lịch. */
export const icalFeeds = pgTable(
  'ical_feeds',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    roomId: uuid('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    channelId: uuid('channel_id')
      .notNull()
      .references(() => salesChannels.id),
    url: text('url').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    lastSyncedAt: ts('last_synced_at'),
    lastStatus: icalFeedStatusEnum('last_status').notNull().default('never'),
    lastError: text('last_error'),
    ...timestamps,
  },
  (t) => [uniqueIndex('ical_feeds_room_url_unique').on(t.roomId, t.url)],
);

// ---------- Booking ----------

/** Một booking là một phòng. Khóa phòng cũng nằm ở đây (kind = 'block') để dùng chung ràng buộc chống trùng. */
export const bookings = pgTable(
  'bookings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    propertyId: uuid('property_id')
      .notNull()
      .references(() => properties.id, { onDelete: 'cascade' }),
    roomId: uuid('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'no action' }),
    kind: bookingKindEnum('kind').notNull().default('reservation'),
    /** Bắt buộc với reservation. */
    channelId: uuid('channel_id').references(() => salesChannels.id),
    /** Mã đặt phòng trên kênh bán (vd: HMABC123 của Airbnb), nhập tay. */
    externalRef: text('external_ref'),
    /** Ngày đến (tính đêm đầu tiên). */
    checkIn: date('check_in', { mode: 'string' }).notNull(),
    /** Ngày đi (không tính đêm). Khoảng lưu trú là [check_in, check_out). */
    checkOut: date('check_out', { mode: 'string' }).notNull(),
    arrivalTime: time('arrival_time'),
    departureTime: time('departure_time'),
    /**
     * Lượt thuê giờ: starts_at/ends_at do API ghi, trigger tính ngày đến = ngày nhận, ngày đi = hôm sau.
     * Booking khác: trigger tính starts_at = ngày đến + giờ nhận của tòa, ends_at = ngày đi + giờ trả.
     * blocked_until = ends_at + thời gian dọn phòng. Ràng buộc chống trùng theo giờ dùng [starts_at, blocked_until).
     */
    hourly: boolean('hourly').notNull().default(false),
    startsAt: localTime('starts_at'),
    endsAt: localTime('ends_at'),
    blockedUntil: localTime('blocked_until'),
    /** Tên combo lúc đặt lượt thuê giờ; null = tự chọn giờ. */
    comboName: text('combo_name'),
    guestName: text('guest_name'),
    guestPhone: text('guest_phone'),
    guestEmail: text('guest_email'),
    residents: jsonb('residents').$type<Resident[]>().notNull().default(sql`'[]'::jsonb`),
    adults: smallint('adults').notNull().default(1),
    children: smallint('children').notNull().default(0),
    /** Cách nhân viên đã nhập tiền; mở lại form đúng kiểu đó. */
    rateMode: rateModeEnum('rate_mode').notNull().default('total'),
    /** Chỉ có khi rate_mode = 'per_night'. */
    nightlyRate: money('nightly_rate'),
    /** Số tiền chủ thực nhận. Nguồn duy nhất cho báo cáo doanh thu. */
    totalAmount: money('total_amount').notNull().default(0),
    notes: text('notes'),
    /**
     * Xóa mềm (cũng là hủy booking): booking ẩn khỏi lịch, danh sách, báo cáo và nhả phòng,
     * nhưng vẫn lưu và chủ đầu tư khôi phục được.
     */
    deletedAt: ts('deleted_at'),
    deletedById: uuid('deleted_by_id').references(() => users.id),
    deleteReason: text('delete_reason'),
    createdById: uuid('created_by_id').references(() => users.id),
    updatedById: uuid('updated_by_id').references(() => users.id),
    /** Tăng mỗi lần sửa; chống hai người sửa cùng lúc ghi đè nhau. */
    version: integer('version').notNull().default(1),
    /** UID của sự kiện trong iCal OTA (chỉ có với booking kéo về). */
    externalUid: text('external_uid'),
    externalSummary: text('external_summary'),
    icalFeedId: uuid('ical_feed_id').references(() => icalFeeds.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    index('bookings_tenant_dates_idx').on(t.tenantId, t.checkIn, t.checkOut),
    index('bookings_room_dates_idx').on(t.roomId, t.checkIn),
    index('bookings_tenant_deleted_idx').on(t.tenantId, t.deletedAt).where(sql`${t.deletedAt} is not null`),
    index('bookings_tenant_ref_idx').on(t.tenantId, t.externalRef),
    uniqueIndex('bookings_feed_uid_unique').on(t.icalFeedId, t.externalUid),
    // Một mã đặt phòng của một kênh chỉ nhập một lần cho mỗi phòng (khách đặt nhiều phòng dùng chung mã).
    uniqueIndex('bookings_external_ref_unique')
      .on(t.tenantId, t.channelId, t.externalRef, t.roomId)
      .where(
        sql`${t.externalRef} is not null and ${t.deletedAt} is null`,
      ),
    check('bookings_dates_check', sql`${t.checkOut} > ${t.checkIn}`),
    check(
      'bookings_amounts_check',
      sql`${t.totalAmount} >= 0 and (${t.nightlyRate} is null or ${t.nightlyRate} >= 0)`,
    ),
    check('bookings_guests_check', sql`${t.adults} >= 0 and ${t.children} >= 0`),
    check(
      'bookings_rate_check',
      sql`${t.rateMode} <> 'per_night' or (${t.nightlyRate} is not null and ${t.totalAmount} = ${t.nightlyRate} * (${t.checkOut} - ${t.checkIn}))`,
    ),
    check('bookings_channel_check', sql`${t.kind} <> 'reservation' or ${t.channelId} is not null`),
    check('bookings_times_check', sql`${t.endsAt} > ${t.startsAt} and ${t.blockedUntil} >= ${t.endsAt}`),
    check(
      'bookings_hourly_check',
      sql`not ${t.hourly} or (${t.kind} = 'reservation' and ${t.rateMode} = 'total' and ${t.endsAt} <= ${t.startsAt} + interval '24 hours')`,
    ),
    // Ràng buộc chống overbooking (EXCLUDE USING gist) và dữ liệu kênh bán ban đầu nằm trong
    // migration tự viết, vì drizzle-kit chưa hỗ trợ: xem drizzle/0001_constraints_and_seed.sql,
    // drizzle/0002_remove_booking_status.sql và drizzle/0023_hourly_stays.sql (chống trùng theo giờ).
  ],
);

// Tệp riêng tư, chỉ gắn chính thức khi lưu hồ sơ Home hoặc khách lưu trú.
export const privateImages = pgTable('private_images', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  propertyId: uuid('property_id').references(() => properties.id),
  bookingId: uuid('booking_id').references(() => bookings.id),
  createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
  kind: text('kind').$type<ImageUpload['kind']>().notNull(),
  backend: text('backend', { enum: ['local', 'r2'] }).notNull(),
  state: text('state', { enum: ['draft', 'linked', 'retired'] }).notNull().default('draft'),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [index('private_images_cleanup_idx').on(t.state, t.createdAt)]);

const leasePrices = () => ({
  rent: money('rent').notNull(),
  electricityRate: money('electricity_rate').notNull(),
  /** Giá nước mỗi phòng, mỗi người, hoặc mỗi m³ khi water_metered. */
  waterRate: money('water_rate').notNull(),
  waterPerPerson: boolean('water_per_person').notNull(),
  waterMetered: boolean('water_metered').notNull().default(false),
  serviceFee: money('service_fee').notNull(),
  /** Khoản phí khác (gửi xe, internet, rác…). Tổng tính bằng hàm SQL lease_fees_total (migration 0022). */
  otherFees: jsonb('other_fees').$type<LeaseFee[]>().notNull().default([]),
  discount: money('discount').notNull(),
});

/** Ràng buộc đơn giá dùng chung cho hợp đồng và từng kỳ. */
const leasePricesValid = (t: { waterMetered: AnyColumn; waterPerPerson: AnyColumn; otherFees: AnyColumn }) =>
  sql`not (${t.waterMetered} and ${t.waterPerPerson}) and lease_fees_valid(${t.otherFees})`;

export const leases = pgTable('leases', {
  bookingId: uuid('booking_id').primaryKey().references(() => bookings.id, { onDelete: 'cascade' }),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  propertyId: uuid('property_id').notNull().references(() => properties.id, { onDelete: 'cascade' }),
  whatsapp: text('whatsapp').notNull(),
  occupants: jsonb('occupants').$type<LeaseContact['occupants']>().notNull(),
  initialMeter: integer('initial_meter').notNull(),
  /** Chỉ số nước lúc bàn giao, dùng khi nước tính theo đồng hồ. */
  initialWater: integer('initial_water').notNull().default(0),
  anchorDay: smallint('anchor_day').notNull(),
  advanceFrom: date('advance_from', { mode: 'string' }),
  externalDeposit: money('external_deposit').notNull().default(0),
  ...leasePrices(),
}, (table) => [
  index('leases_scope_idx').on(table.tenantId, table.propertyId),
  check('leases_meter_check', sql`${table.initialMeter} >= 0 and ${table.initialWater} >= 0`),
  check('leases_prices_check', leasePricesValid(table)),
  check('leases_anchor_check', sql`${table.anchorDay} between 1 and 31`),
  check('leases_deposit_check', sql`${table.externalDeposit} >= 0`),
]);

export const leasePaymentOptions = pgTable('lease_payment_options', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  propertyId: uuid('property_id').notNull().references(() => properties.id, { onDelete: 'cascade' }),
  config: jsonb('config').$type<PaymentOptionInput>().notNull(),
  isActive: boolean('is_active').notNull().default(true),
}, (table) => [
  uniqueIndex('lease_payment_options_label_idx').on(table.tenantId, table.propertyId,
    sql`lower(${table.config}->>'label')`).where(sql`${table.isActive}`),
]);

export const leasePeriods = pgTable('lease_periods', {
  bookingId: uuid('booking_id').notNull().references(() => leases.bookingId, { onDelete: 'cascade' }),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  propertyId: uuid('property_id').notNull().references(() => properties.id, { onDelete: 'cascade' }),
  start: date('start_date', { mode: 'string' }).notNull(),
  end: date('end_date', { mode: 'string' }).notNull(),
  fullEnd: date('full_end', { mode: 'string' }).notNull(),
  opening: boolean('opening').notNull().default(false),
  rentStart: date('rent_start', { mode: 'string' }),
  rentEnd: date('rent_end', { mode: 'string' }),
  rentFullEnd: date('rent_full_end', { mode: 'string' }),
  fees: jsonb('checkout_fees').$type<CheckoutFees>(),
  depositCharge: money('deposit_charge').notNull().default(0),
  depositUsed: money('deposit_used').notNull().default(0),
  extras: jsonb('checkout_extras').$type<CheckoutExtras>(),
  people: smallint('people').notNull(),
  ...leasePrices(),
  startMeter: integer('start_meter'),
  endMeter: integer('end_meter'),
  /** Chỉ số nước (m³) của kỳ tính nước theo đồng hồ. Kỳ khác để null. */
  startWater: integer('start_water'),
  endWater: integer('end_water'),
  total: money('total'),
  invoice: jsonb('invoice').$type<InvoiceHeader>(),
  invoiceLanguage: invoiceLanguageEnum('invoice_language'),
  sentAt: ts('sent_at'),
  confirmedAt: ts('confirmed_at'),
  paymentMethod: paymentMethodEnum('payment_method'),
  paymentReference: text('payment_reference'),
  credit: money('credit').notNull().default(0),
  installments: jsonb('installments').$type<Installment[]>().notNull().default([]),
  collection: jsonb('collection').$type<LeaseCollection>(),
  collectedBy: text('collected_by'),
  paidAt: ts('paid_at'),
}, (table) => [
  primaryKey({ columns: [table.bookingId, table.start, table.opening] }),
  uniqueIndex('lease_periods_rent_unique').on(table.bookingId, table.rentStart),
  check('lease_periods_deposit_check', sql`
    ${table.depositCharge} >= 0 and ${table.depositUsed} >= 0
    and (${table.opening} or ${table.depositCharge} = 0)
    and (${table.rentStart} is null or ${table.depositUsed} = 0)
    and (${table.total} is not null or ${table.depositUsed} = 0)
  `),
  check('lease_periods_rent_dates_check', sql`
    (case when ${table.rentStart} is null then
      not ${table.opening} and ${table.rentEnd} is null and ${table.rentFullEnd} is null
      and ${table.rent} = 0 and ${table.discount} = 0
    else
      ${table.rentEnd} is not null and ${table.rentFullEnd} is not null
      and ${table.rentStart} < ${table.rentEnd} and ${table.rentEnd} <= ${table.rentFullEnd}
      and (${table.rentStart} = ${table.start} or ${table.rentStart} = ${table.end})
    end)
    and (not ${table.opening} or (${table.rentStart} = ${table.start}
      and ${table.waterRate} = 0 and ${table.serviceFee} = 0 and ${table.electricityRate} = 0
      and lease_fees_total(${table.otherFees}, ${table.people}) = 0
      and ${table.startMeter} is not distinct from ${table.endMeter}))
  `),
  index('lease_periods_due_idx').on(table.tenantId, table.propertyId, table.end).where(sql`${table.paidAt} is null`),
  check('lease_periods_dates_check', sql`${table.start} < ${table.end} and ${table.end} <= ${table.fullEnd}`),
  check('lease_periods_invoice_check', sql`
    (${table.invoice} is null or ${table.total} is not null)
    and (${table.sentAt} is null) = (${table.invoiceLanguage} is null)
    and (${table.sentAt} is null or ${table.invoice} is not null)
    and (${table.confirmedAt} is null or ${table.sentAt} is not null)
    and (${table.paidAt} is null or ${table.invoice} is null or
      (${table.confirmedAt} is not null and (${table.paymentMethod} is not null or ${table.collection} is not null)
        and ${table.collectedBy} is not null))
    and (${table.paidAt} is not null or
      (${table.paymentMethod} is null and ${table.paymentReference} is null and ${table.collectedBy} is null))
  `),
  check('lease_periods_installments_check', sql`
    jsonb_typeof(${table.installments}) = 'array' and
    (${table.installments} = '[]'::jsonb or ${table.paidAt} is null or ${table.collection} is not null)
  `),
  check('lease_periods_collection_check', sql`
    ${table.credit} >= 0 and (${table.collection} is null or (
      ${table.paidAt} is not null and ${table.confirmedAt} is not null
      and ${table.collection} ?& array['lines', 'received', 'returned', 'retained', 'forwarded']
      and jsonb_typeof(${table.collection}->'lines') = 'array'
      and (${table.collection}->>'returned')::numeric >= 0
      and (${table.collection}->>'forwarded')::numeric >= 0
      and (${table.collection}->>'retained')::numeric between 0 and 10000
      and (not (${table.collection} ? 'waived') or (
        jsonb_typeof(${table.collection}->'waived') = 'number'
        and (${table.collection}->>'waived')::numeric between 1 and 999
        and (${table.collection}->>'received')::numeric > 0
        and (${table.collection}->>'returned')::numeric = 0
        and (${table.collection}->>'forwarded')::numeric = 0
        and (${table.collection}->>'retained')::numeric = 0
      ))
      and (${table.collection}->>'received')::numeric + ${table.credit} + ${table.depositUsed}
        + coalesce((${table.collection}->>'waived')::numeric, 0)
        = ${table.total} + (${table.collection}->>'forwarded')::numeric + (${table.collection}->>'retained')::numeric
    ))
  `),
  check('lease_periods_prices_check', sql`${table.people} > 0 and ${table.rent} >= 0 and ${table.electricityRate} >= 0
    and ${table.waterRate} >= 0 and ${table.serviceFee} >= 0 and ${table.discount} >= 0 and ${leasePricesValid(table)}`),
  // Nước theo đồng hồ (trừ hóa đơn nhận phòng): cần cả hai chỉ số và tính như điện. Kỳ khác không lưu chỉ số nước.
  check('lease_periods_bill_check', sql`(
    ${table.total} is null and ${table.startMeter} is null and ${table.endMeter} is null and ${table.paidAt} is null
    and ${table.startWater} is null and ${table.endWater} is null
  ) or (
    ${table.total} is not null and ${table.total} >= 0 and ${table.startMeter} is not null and ${table.startMeter} >= 0
    and ${table.endMeter} is not null and ${table.endMeter} >= ${table.startMeter}
    and (case when ${table.waterMetered} and not ${table.opening}
      then ${table.startWater} is not null and ${table.startWater} >= 0
        and ${table.endWater} is not null and ${table.endWater} >= ${table.startWater}
      else ${table.startWater} is null and ${table.endWater} is null end)
    and ${table.total} = ${table.rent} + (${table.endMeter} - ${table.startMeter}) * ${table.electricityRate}
      + (case when ${table.waterMetered} and not ${table.opening}
        then (${table.endWater} - ${table.startWater}) * ${table.waterRate}
        else ${table.waterRate} * (case when ${table.waterPerPerson} then ${table.people} else 1 end) end)
      + ${table.serviceFee} + lease_fees_total(${table.otherFees}, ${table.people}) - ${table.discount}
      + ${table.depositCharge} + coalesce((${table.extras}->>'damage')::numeric, 0)
      + coalesce((${table.extras}->>'cleaning')::numeric, 0)
  )`),
]);

/** Với mỗi booking OTA: đã khóa lịch trên các kênh còn lại chưa. */
export const bookingChannelClosures = pgTable(
  'booking_channel_closures',
  {
    bookingId: uuid('booking_id')
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    channelId: uuid('channel_id')
      .notNull()
      .references(() => salesChannels.id, { onDelete: 'cascade' }),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    closedAt: ts('closed_at'),
    closedById: uuid('closed_by_id').references(() => users.id),
    reopenedAt: ts('reopened_at'),
    reopenedById: uuid('reopened_by_id').references(() => users.id),
  },
  (t) => [primaryKey({ columns: [t.bookingId, t.channelId] })],
);

/** Booking kéo từ OTA về nhưng phòng đã có người: cần xử lý ngay. */
export const syncConflicts = pgTable(
  'sync_conflicts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    roomId: uuid('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    icalFeedId: uuid('ical_feed_id')
      .notNull()
      .references(() => icalFeeds.id, { onDelete: 'cascade' }),
    externalUid: text('external_uid').notNull(),
    checkIn: date('check_in', { mode: 'string' }).notNull(),
    checkOut: date('check_out', { mode: 'string' }).notNull(),
    summary: text('summary'),
    conflictingBookingId: uuid('conflicting_booking_id').references(() => bookings.id, {
      onDelete: 'set null',
    }),
    detectedAt: ts('detected_at').notNull().defaultNow(),
    resolvedAt: ts('resolved_at'),
    resolvedById: uuid('resolved_by_id').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [
    uniqueIndex('sync_conflicts_event_unique').on(
      t.icalFeedId,
      t.externalUid,
      t.checkIn,
      t.checkOut,
    ),
    index('sync_conflicts_tenant_open_idx').on(t.tenantId).where(sql`${t.resolvedAt} is null`),
  ],
);

// ---------- Nhật ký, mẫu tin nhắn ----------

/** Thay đổi của một trường: [giá trị cũ, giá trị mới]. */
export type AuditChanges = Record<string, [unknown, unknown]>;

/** Nhật ký thao tác. Chỉ được thêm: trigger trong migration chặn sửa và xóa. */
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
    requestId: uuid('request_id'),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    /** Lưu cố định tên và vai trò lúc thao tác. */
    actorName: text('actor_name').notNull(),
    actorRole: text('actor_role').notNull(),
    /** Quản trị hệ thống đang đăng nhập thay để hỗ trợ (không khóa ngoại: nhật ký chỉ được thêm). */
    impersonatorId: uuid('impersonator_id'),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: uuid('entity_id').notNull(),
    propertyId: uuid('property_id'),
    changes: jsonb('changes').$type<AuditChanges>(),
    /** Bản chụp đầy đủ khi tạo hoặc xóa. */
    snapshot: jsonb('snapshot').$type<Record<string, unknown>>(),
    ip: inet('ip'),
    userAgent: text('user_agent'),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('audit_logs_request_unique')
      .on(t.tenantId, t.actorId, t.requestId)
      .where(sql`${t.requestId} is not null`),
    index('audit_logs_entity_idx').on(t.tenantId, t.entityType, t.entityId, t.createdAt),
    index('audit_logs_tenant_idx').on(t.tenantId, t.createdAt),
  ],
);

/** Mẫu tin nhắn gửi khách (hướng dẫn nhận phòng…). property_id null = dùng cho mọi tòa. */
export const messageTemplates = pgTable(
  'message_templates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    propertyId: uuid('property_id').references(() => properties.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    body: text('body').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    ...timestamps,
  },
  (t) => [index('message_templates_tenant_idx').on(t.tenantId)],
);

// ---------- Relations (cho db.query.*) ----------
export const plansRelations = relations(plans, ({ many }) => ({
  tenants: many(tenants),
}));

export const tenantsRelations = relations(tenants, ({ one, many }) => ({
  plan: one(plans, { fields: [tenants.planId], references: [plans.id] }),
  properties: many(properties),
  users: many(users),
  subscriptions: many(tenantSubscriptions),
}));

export const tenantSubscriptionsRelations = relations(tenantSubscriptions, ({ one }) => ({
  tenant: one(tenants, { fields: [tenantSubscriptions.tenantId], references: [tenants.id] }),
  plan: one(plans, { fields: [tenantSubscriptions.planId], references: [plans.id] }),
}));

export const propertiesRelations = relations(properties, ({ one, many }) => ({
  tenant: one(tenants, { fields: [properties.tenantId], references: [tenants.id] }),
  rooms: many(rooms),
}));

export const roomsRelations = relations(rooms, ({ one, many }) => ({
  property: one(properties, { fields: [rooms.propertyId], references: [properties.id] }),
  feeds: many(icalFeeds),
  bookings: many(bookings),
  listings: many(roomChannelListings),
}));

export const roomChannelListingsRelations = relations(roomChannelListings, ({ one }) => ({
  room: one(rooms, { fields: [roomChannelListings.roomId], references: [rooms.id] }),
  channel: one(salesChannels, {
    fields: [roomChannelListings.channelId],
    references: [salesChannels.id],
  }),
}));

export const icalFeedsRelations = relations(icalFeeds, ({ one }) => ({
  room: one(rooms, { fields: [icalFeeds.roomId], references: [rooms.id] }),
  channel: one(salesChannels, { fields: [icalFeeds.channelId], references: [salesChannels.id] }),
}));

export const bookingsRelations = relations(bookings, ({ one }) => ({
  room: one(rooms, { fields: [bookings.roomId], references: [rooms.id] }),
  property: one(properties, { fields: [bookings.propertyId], references: [properties.id] }),
  channel: one(salesChannels, { fields: [bookings.channelId], references: [salesChannels.id] }),
  feed: one(icalFeeds, { fields: [bookings.icalFeedId], references: [icalFeeds.id] }),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  tenant: one(tenants, { fields: [users.tenantId], references: [tenants.id] }),
  propertyAccess: many(userPropertyAccess),
}));

export const userPropertyAccessRelations = relations(userPropertyAccess, ({ one }) => ({
  user: one(users, { fields: [userPropertyAccess.userId], references: [users.id] }),
  property: one(properties, {
    fields: [userPropertyAccess.propertyId],
    references: [properties.id],
  }),
}));
