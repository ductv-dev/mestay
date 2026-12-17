import { z } from 'zod';
import {
  BOOKING_KINDS,
  BOOKING_SOURCES,
  BOOKING_STATUSES,
  CHANNELS,
  TENANT_ROLES,
} from './constants';
import { diffDays, isValidIsoDate } from './dates';

export const isoDateSchema = z
  .string()
  .refine(isValidIsoDate, { message: 'Ngày không hợp lệ (định dạng YYYY-MM-DD)' });

const money = z.number().int('Số tiền phải là số nguyên').min(0, 'Số tiền không được âm');
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v === '' ? undefined : v));

/** Dùng khi cập nhật: chuỗi rỗng nghĩa là xóa giá trị (null), bỏ trống key nghĩa là giữ nguyên. */
const clearableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v === '' ? null : v));

const emailSchema = z.string().trim().toLowerCase().pipe(z.email('Email không hợp lệ'));

// ---------- Auth ----------
export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Vui lòng nhập mật khẩu'),
});
export type LoginInput = z.infer<typeof loginSchema>;

// ---------- Tòa nhà (property) ----------
export const propertyInputSchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên tòa').max(120),
  address: optionalText(255),
  city: z.string().trim().max(80).default('Đà Nẵng'),
});
export type PropertyInput = z.input<typeof propertyInputSchema>;

export const propertyUpdateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  address: clearableText(255),
  city: z.string().trim().max(80).optional(),
  isActive: z.boolean().optional(),
});
export type PropertyUpdate = z.input<typeof propertyUpdateSchema>;

// ---------- Loại phòng & phòng ----------
export const roomTypeInputSchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên loại phòng').max(80),
  capacity: z.number().int().min(1).max(50).default(2),
  baseRate: money.default(0),
});
export type RoomTypeInput = z.input<typeof roomTypeInputSchema>;

export const roomInputSchema = z.object({
  propertyId: z.uuid(),
  roomTypeId: z.uuid().nullish(),
  name: z.string().trim().min(1, 'Vui lòng nhập tên/số phòng').max(40),
  sortOrder: z.number().int().default(0),
});
export type RoomInput = z.input<typeof roomInputSchema>;

export const roomUpdateSchema = z.object({
  roomTypeId: z.uuid().nullish(),
  name: z.string().trim().min(1).max(40).optional(),
  sortOrder: z.number().int().optional(),
  isActive: z.boolean().optional(),
});
export type RoomUpdate = z.input<typeof roomUpdateSchema>;

// ---------- iCal ----------
export const icalFeedInputSchema = z.object({
  channel: z.enum(CHANNELS),
  url: z.url({ protocol: /^https?$/, message: 'Link iCal phải bắt đầu bằng http(s)://' }),
});
export type IcalFeedInput = z.input<typeof icalFeedInputSchema>;

// ---------- Booking ----------
const bookingFields = {
  roomId: z.uuid(),
  kind: z.enum(BOOKING_KINDS).default('reservation'),
  source: z.enum(BOOKING_SOURCES).default('direct'),
  status: z.enum(BOOKING_STATUSES).default('confirmed'),
  checkIn: isoDateSchema,
  checkOut: isoDateSchema,
  guestName: optionalText(120),
  guestPhone: optionalText(30),
  guestEmail: z
    .union([z.literal(''), emailSchema])
    .optional()
    .transform((v) => (v === '' ? undefined : v)),
  guestsCount: z.number().int().min(1).max(50).optional(),
  totalAmount: money.default(0),
  paidAmount: money.default(0),
  notes: optionalText(2000),
  /** Mã đặt phòng trên kênh bán (OTA), dùng để đối soát và chống nhập trùng. */
  externalRef: optionalText(60).transform((v) => v?.toUpperCase()),
};

const MAX_STAY_NIGHTS = 365;

export const bookingInputSchema = z
  .object(bookingFields)
  .refine((b) => b.checkOut > b.checkIn, {
    path: ['checkOut'],
    message: 'Ngày trả phòng phải sau ngày nhận phòng',
  })
  .refine((b) => diffDays(b.checkIn, b.checkOut) <= MAX_STAY_NIGHTS, {
    path: ['checkOut'],
    message: `Tối đa ${MAX_STAY_NIGHTS} đêm`,
  })
  .refine((b) => b.kind === 'block' || !!b.guestName, {
    path: ['guestName'],
    message: 'Vui lòng nhập tên khách',
  });
export type BookingInput = z.input<typeof bookingInputSchema>;

export const bookingUpdateSchema = z
  .object({
    roomId: bookingFields.roomId.optional(),
    status: bookingFields.status.optional(),
    checkIn: isoDateSchema.optional(),
    checkOut: isoDateSchema.optional(),
    guestName: clearableText(120),
    guestPhone: clearableText(30),
    guestEmail: z
      .union([z.literal(''), emailSchema])
      .nullish()
      .transform((v) => (v === '' ? null : v)),
    guestsCount: z.number().int().min(1).max(50).nullish(),
    totalAmount: money.optional(),
    paidAmount: money.optional(),
    notes: clearableText(2000),
    externalRef: clearableText(60).transform((v) => (typeof v === 'string' ? v.toUpperCase() : v)),
  })
  .refine((b) => !b.checkIn || !b.checkOut || b.checkOut > b.checkIn, {
    path: ['checkOut'],
    message: 'Ngày trả phòng phải sau ngày nhận phòng',
  });
export type BookingUpdate = z.input<typeof bookingUpdateSchema>;

// ---------- Query khoảng ngày ----------
const MAX_RANGE_DAYS = 400;

export const dateRangeQuerySchema = z
  .object({
    from: isoDateSchema,
    to: isoDateSchema,
    propertyId: z.uuid().optional(),
  })
  .refine((q) => q.to >= q.from, { path: ['to'], message: '`to` phải >= `from`' })
  .refine((q) => diffDays(q.from, q.to) <= MAX_RANGE_DAYS, {
    path: ['to'],
    message: `Khoảng ngày tối đa ${MAX_RANGE_DAYS} ngày`,
  });
export type DateRangeQuery = z.infer<typeof dateRangeQuerySchema>;

export const bookingListQuerySchema = z.object({
  from: isoDateSchema,
  to: isoDateSchema,
  propertyId: z.uuid().optional(),
  status: z.enum(BOOKING_STATUSES).optional(),
  source: z.enum(BOOKING_SOURCES).optional(),
  q: z.string().trim().max(100).optional(),
});
export type BookingListQuery = z.infer<typeof bookingListQuerySchema>;

// ---------- Người dùng ----------
export const userInputSchema = z.object({
  email: emailSchema,
  fullName: z.string().trim().min(1, 'Vui lòng nhập họ tên').max(120),
  password: z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự').max(128),
  role: z.enum(TENANT_ROLES),
  propertyIds: z.array(z.uuid()).default([]),
});
export type UserInput = z.input<typeof userInputSchema>;

// ---------- Quản trị hệ thống: tạo khách hàng (tenant) ----------
export const tenantInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/, 'Chỉ gồm a-z, 0-9 và dấu gạch ngang'),
  owner: z.object({
    email: emailSchema,
    fullName: z.string().trim().min(1).max(120),
    password: z.string().min(8).max(128),
  }),
});
export type TenantInput = z.input<typeof tenantInputSchema>;
