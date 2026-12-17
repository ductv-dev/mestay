import {
  BOOKING_KINDS,
  BOOKING_SOURCES,
  BOOKING_STATUSES,
  CHANNELS,
  ICAL_FEED_STATUSES,
  ROLES,
} from '@mestay/shared';
import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/*
 * Cấu trúc dữ liệu nhiều khách hàng (multi-tenant):
 *   tenant (chủ đầu tư, ví dụ NM Home) → property (tòa/home) → room_type → room → booking
 * Mọi bảng nghiệp vụ đều có tenant_id để tách dữ liệu giữa các khách hàng.
 */

export const roleEnum = pgEnum('user_role', ROLES);
export const channelEnum = pgEnum('channel', CHANNELS);
export const bookingSourceEnum = pgEnum('booking_source', BOOKING_SOURCES);
export const bookingStatusEnum = pgEnum('booking_status', BOOKING_STATUSES);
export const bookingKindEnum = pgEnum('booking_kind', BOOKING_KINDS);
export const icalFeedStatusEnum = pgEnum('ical_feed_status', ICAL_FEED_STATUSES);

// Tiền lưu dạng numeric(14,0) (VND không có số lẻ), đọc ra là number.
const money = (name: string) =>
  numeric(name, { precision: 14, scale: 0, mode: 'number' }).notNull().default(0);

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
    .notNull()
    .defaultNow()
    .$onUpdate(() => sql`now()`),
};

export const tenants = pgTable('tenants', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps,
});

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // null với super_admin (quản trị toàn hệ thống)
    tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    fullName: text('full_name').notNull(),
    role: roleEnum('role').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true, mode: 'date' }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('users_email_unique').on(sql`lower(${t.email})`),
    index('users_tenant_idx').on(t.tenantId),
    check(
      'users_tenant_role_check',
      sql`(${t.role} = 'super_admin' and ${t.tenantId} is null) or (${t.role} <> 'super_admin' and ${t.tenantId} is not null)`,
    ),
  ],
);

export const properties = pgTable(
  'properties',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    address: text('address'),
    city: text('city').notNull().default('Đà Nẵng'),
    isActive: boolean('is_active').notNull().default(true),
    ...timestamps,
  },
  (t) => [index('properties_tenant_idx').on(t.tenantId)],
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
  },
  (t) => [primaryKey({ columns: [t.userId, t.propertyId] })],
);

export const roomTypes = pgTable(
  'room_types',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    propertyId: uuid('property_id')
      .notNull()
      .references(() => properties.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    capacity: integer('capacity').notNull().default(2),
    baseRate: money('base_rate'),
    ...timestamps,
  },
  (t) => [uniqueIndex('room_types_property_name_unique').on(t.propertyId, t.name)],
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
    roomTypeId: uuid('room_type_id').references(() => roomTypes.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    /** Token bí mật trong link iCal xuất cho OTA. Đổi token = vô hiệu link cũ. */
    icalExportToken: text('ical_export_token')
      .notNull()
      .unique()
      .default(sql`replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')`),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('rooms_property_name_unique').on(t.propertyId, t.name),
    index('rooms_tenant_idx').on(t.tenantId),
  ],
);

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
    channel: channelEnum('channel').notNull(),
    url: text('url').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true, mode: 'date' }),
    lastStatus: icalFeedStatusEnum('last_status').notNull().default('never'),
    lastError: text('last_error'),
    ...timestamps,
  },
  (t) => [uniqueIndex('ical_feeds_room_url_unique').on(t.roomId, t.url)],
);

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
      .references(() => rooms.id, { onDelete: 'cascade' }),
    kind: bookingKindEnum('kind').notNull().default('reservation'),
    source: bookingSourceEnum('source').notNull().default('direct'),
    status: bookingStatusEnum('status').notNull().default('confirmed'),
    /** Ngày nhận phòng (tính đêm đầu tiên). */
    checkIn: date('check_in', { mode: 'string' }).notNull(),
    /** Ngày trả phòng (không tính đêm). Khoảng lưu trú là [check_in, check_out). */
    checkOut: date('check_out', { mode: 'string' }).notNull(),
    guestName: text('guest_name'),
    guestPhone: text('guest_phone'),
    guestEmail: text('guest_email'),
    guestsCount: integer('guests_count'),
    totalAmount: money('total_amount'),
    paidAmount: money('paid_amount'),
    currency: text('currency').notNull().default('VND'),
    notes: text('notes'),
    /** Mã đặt phòng trên kênh bán (vd: HMABC123 của Airbnb, số booking của Booking.com), nhập tay. */
    externalRef: text('external_ref'),
    /** UID của sự kiện trong iCal OTA (chỉ có với booking kéo về). */
    externalUid: text('external_uid'),
    externalSummary: text('external_summary'),
    icalFeedId: uuid('ical_feed_id').references(() => icalFeeds.id, { onDelete: 'set null' }),
    createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true, mode: 'date' }),
    ...timestamps,
  },
  (t) => [
    index('bookings_tenant_dates_idx').on(t.tenantId, t.checkIn, t.checkOut),
    index('bookings_room_idx').on(t.roomId),
    uniqueIndex('bookings_feed_uid_unique').on(t.icalFeedId, t.externalUid),
    // Cùng một mã đặt phòng của một kênh không được nhập hai lần (trừ booking đã hủy).
    uniqueIndex('bookings_external_ref_unique')
      .on(t.tenantId, t.source, t.externalRef)
      .where(sql`${t.externalRef} is not null and ${t.status} <> 'cancelled'`),
    check('bookings_dates_check', sql`${t.checkOut} > ${t.checkIn}`),
    // Ràng buộc chống overbooking (EXCLUDE USING gist) nằm trong migration tự viết,
    // vì drizzle-kit chưa hỗ trợ: xem drizzle/*_booking_no_overlap.sql
  ],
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
    detectedAt: timestamp('detected_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true, mode: 'date' }),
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

// ---------- Relations (cho db.query.*) ----------
export const tenantsRelations = relations(tenants, ({ many }) => ({
  properties: many(properties),
  users: many(users),
}));

export const propertiesRelations = relations(properties, ({ one, many }) => ({
  tenant: one(tenants, { fields: [properties.tenantId], references: [tenants.id] }),
  roomTypes: many(roomTypes),
  rooms: many(rooms),
}));

export const roomTypesRelations = relations(roomTypes, ({ one, many }) => ({
  property: one(properties, { fields: [roomTypes.propertyId], references: [properties.id] }),
  rooms: many(rooms),
}));

export const roomsRelations = relations(rooms, ({ one, many }) => ({
  property: one(properties, { fields: [rooms.propertyId], references: [properties.id] }),
  roomType: one(roomTypes, { fields: [rooms.roomTypeId], references: [roomTypes.id] }),
  feeds: many(icalFeeds),
  bookings: many(bookings),
}));

export const icalFeedsRelations = relations(icalFeeds, ({ one }) => ({
  room: one(rooms, { fields: [icalFeeds.roomId], references: [rooms.id] }),
}));

export const bookingsRelations = relations(bookings, ({ one }) => ({
  room: one(rooms, { fields: [bookings.roomId], references: [rooms.id] }),
  property: one(properties, { fields: [bookings.propertyId], references: [properties.id] }),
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
