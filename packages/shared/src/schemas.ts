import { z } from 'zod';
import {
  BOOKING_KINDS,
  CHANNEL_ICON_KEYS,
  DEFAULT_PROPERTY_FEATURES,
  INVOICE_LANGUAGES,
  LEASE_FEE_BASES,
  MAX_HOURLY_COMBOS,
  MAX_HOURLY_MINUTES,
  MAX_LEASE_FEES,
  MAX_TURNOVER_MINUTES,
  MIN_HOURLY_MINUTES,
  PAYMENT_METHODS,
  PROPERTY_FEATURES,
  PROPERTY_TYPES,
  RATE_MODES,
  RENTAL_MODES,
  TENANT_ROLES,
} from './constants';
import { diffDays, diffMinutes, isValidIsoDate, isValidLocalDateTime } from './dates';

export const isoDateSchema = z
  .string()
  .refine(isValidIsoDate, { message: 'Ngày không hợp lệ (định dạng YYYY-MM-DD)' });

const money = z.number().int('Số tiền phải là số nguyên').min(0, 'Số tiền không được âm');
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

// ---------- Dùng chung ----------
const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'Giờ không hợp lệ (HH:mm)')
  .transform((v) => v.slice(0, 5));
const optionalInt = (min: number, max: number) => z.number().int().min(min).max(max).nullish();

/** Trường thông tin tự do: [{ label, value }]. */
export const extraInfoSchema = z
  .array(
    z.object({
      label: z.string().trim().min(1, 'Nhập tên trường').max(60),
      value: z.string().trim().max(500),
    }),
  )
  .max(30);

export const homeInputSchema = z.strictObject({
  name: z.string().trim().min(1, 'Nhập tên Home').max(120),
  phone: z.string().trim().max(30).refine((value) => /^\+?\d{7,15}$/.test(value.replace(/[ .()-]/g, '')), 'Nhập số điện thoại liên hệ hợp lệ'),
  email: z.union([z.literal(''), emailSchema]).default(''),
  address: z.string().trim().max(255).default(''),
  logoId: z.uuid().nullable().default(null),
});
export type HomeInput = z.output<typeof homeInputSchema>;

export const documentKinds = ['idFront', 'idBack', 'passport', 'visa'] as const;
export type DocumentKind = typeof documentKinds[number];
export const imageUploadSchema = z.union([
  z.strictObject({ kind: z.literal('logo') }),
  z.strictObject({ kind: z.enum(documentKinds), propertyId: z.uuid() }),
]);
export type ImageUpload = z.infer<typeof imageUploadSchema>;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_IMAGE_PIXELS = 36_000_000;
export const IMAGE_MAX_SIDE = { logo: 512, document: 2048 } as const;

// ---------- Đơn giá thuê tháng ----------
const leaseMoney = money.max(999_999_999_999, 'Đơn giá quá lớn');
const leaseFeeSchema = z.strictObject({
  name: z.string().trim().min(1, 'Nhập tên khoản phí').max(60, 'Tên khoản phí tối đa 60 ký tự'),
  amount: leaseMoney,
  per: z.enum(LEASE_FEE_BASES, { error: 'Chọn cách tính khoản phí' }),
  quantity: z.number().int('Số lượng phải là số nguyên').min(1, 'Số lượng ít nhất là 1').max(99, 'Số lượng tối đa 99'),
}).transform((fee) => fee.per === 'unit' ? fee : { ...fee, quantity: 1 });
export type LeaseFee = z.infer<typeof leaseFeeSchema>;
const leaseFeesSchema = z.array(leaseFeeSchema).max(MAX_LEASE_FEES, `Tối đa ${MAX_LEASE_FEES} khoản phí khác`);
const utilityFields = {
  electricityRate: leaseMoney,
  waterRate: leaseMoney,
  waterPerPerson: z.boolean(),
  serviceFee: leaseMoney,
};
const waterModeValid = (prices: { waterMetered?: boolean; waterPerPerson: boolean }) =>
  !(prices.waterMetered && prices.waterPerPerson);
const waterModeError = { path: ['waterPerPerson'], message: 'Nước theo đồng hồ không tính theo người' };
/** Đơn giá thuê tháng mặc định của tòa: điền sẵn khi tạo hợp đồng. Tiền phòng nhập theo từng hợp đồng. */
export const leaseDefaultsSchema = z.strictObject({
  ...utilityFields,
  waterMetered: z.boolean(),
  otherFees: leaseFeesSchema,
}).refine(waterModeValid, waterModeError);
export type LeaseDefaults = z.infer<typeof leaseDefaultsSchema>;

// ---------- Tòa nhà (property) ----------
/** Bỏ trùng và xếp theo thứ tự cố định để so sánh, lưu ổn định. */
const propertyFeaturesSchema = z
  .array(z.enum(PROPERTY_FEATURES, { error: 'Tính năng không hợp lệ' }))
  .max(20)
  .transform((list) => PROPERTY_FEATURES.filter((feature) => list.includes(feature)))
  .refine((list) => list.includes('daily') || list.includes('monthly'), 'Chọn ít nhất thuê ngày hoặc thuê tháng')
  .refine((list) => !list.includes('hourly') || list.includes('daily'), 'Thuê giờ cần bật cùng thuê ngày');

const nullable = <T extends z.ZodType>(schema: T) => schema.nullish().transform((value) => value ?? null);

/**
 * Combo thuê giờ do chủ tự đặt. Có hai kiểu: theo số giờ kể từ lúc nhận (`minutes`), hoặc trả phòng
 * vào giờ cố định (`endTime`, ví dụ qua đêm trả 12:00 hôm sau). Khung nhận (`startFrom`–`startTo`) có thể qua nửa đêm.
 */
export const hourlyComboSchema = z.strictObject({
  name: z.string().trim().min(1, 'Nhập tên combo').max(60),
  price: money,
  minutes: nullable(z.number().int().min(MIN_HOURLY_MINUTES, `Combo dài ít nhất ${MIN_HOURLY_MINUTES} phút`)
    .max(MAX_HOURLY_MINUTES, 'Combo dài tối đa 24 giờ')),
  endTime: nullable(timeSchema),
  startFrom: nullable(timeSchema),
  startTo: nullable(timeSchema),
  /** Phụ thu mỗi giờ ở thêm; null = không bán thêm giờ. */
  extraHourPrice: nullable(money),
})
  .refine((combo) => (combo.minutes === null) !== (combo.endTime === null), {
    path: ['minutes'], message: 'Chọn số giờ hoặc giờ trả cố định',
  })
  .refine((combo) => (combo.startFrom === null) === (combo.startTo === null), {
    path: ['startTo'], message: 'Nhập đủ giờ bắt đầu và kết thúc của khung nhận',
  })
  .refine((combo) => combo.startFrom === null || combo.startFrom !== combo.startTo, {
    path: ['startTo'], message: 'Khung nhận phải có giờ bắt đầu khác giờ kết thúc',
  });
export type HourlyCombo = z.output<typeof hourlyComboSchema>;
export type HourlyComboInput = z.input<typeof hourlyComboSchema>;

export const hourlyCombosSchema = z.array(hourlyComboSchema).max(MAX_HOURLY_COMBOS, `Tối đa ${MAX_HOURLY_COMBOS} combo`)
  .refine((combos) => new Set(combos.map((combo) => combo.name.toLowerCase())).size === combos.length, 'Tên combo bị trùng');

const propertyFields = {
  businessType: z.enum(PROPERTY_TYPES, { error: 'Chọn mô hình kinh doanh' }),
  features: propertyFeaturesSchema,
  purpose: clearableText(160),
  name: z.string().trim().min(1, 'Vui lòng nhập tên tòa').max(120),
  signName: clearableText(120),
  address: clearableText(255),
  city: z.string().trim().max(80),
  mapUrl: z
    .union([z.literal(''), z.url({ protocol: /^https?$/, message: 'Link bản đồ phải bắt đầu bằng http(s)://' })])
    .nullish()
    .transform((v) => (v === '' ? null : v)),
  phone: clearableText(30),
  checkInTime: timeSchema,
  checkOutTime: timeSchema,
  gateCode: clearableText(60),
  lobbyWifiName: clearableText(60),
  lobbyWifiPassword: clearableText(60),
  parkingNote: clearableText(500),
  notes: clearableText(2000),
  extraInfo: extraInfoSchema,
  sortOrder: z.number().int(),
  /** null = chưa đặt đơn giá mặc định. */
  leaseDefaults: leaseDefaultsSchema.nullish(),
  /** Thời gian dọn phòng sau mỗi lượt (phút), áp cho lượt mới. */
  turnoverMinutes: z.number().int().min(0, 'Thời gian dọn không được âm').max(MAX_TURNOVER_MINUTES, `Tối đa ${MAX_TURNOVER_MINUTES} phút`),
  hourlyCombos: hourlyCombosSchema,
};

export const propertyInputSchema = z.object({
  ...propertyFields,
  businessType: propertyFields.businessType.default('apartment'),
  features: propertyFields.features.optional(),
  city: propertyFields.city.default('Đà Nẵng'),
  checkInTime: propertyFields.checkInTime.default('14:00'),
  checkOutTime: propertyFields.checkOutTime.default('12:00'),
  turnoverMinutes: propertyFields.turnoverMinutes.optional(),
  hourlyCombos: propertyFields.hourlyCombos.optional(),
  extraInfo: extraInfoSchema.default([]),
  sortOrder: propertyFields.sortOrder.default(0),
}).transform(({ features, ...input }) => ({
  ...input,
  // Không chọn tính năng thì lấy mặc định của mô hình kinh doanh.
  features: features ?? [...DEFAULT_PROPERTY_FEATURES[input.businessType]],
}));
export type PropertyInput = z.input<typeof propertyInputSchema>;

export const propertyUpdateSchema = z
  .object({ ...propertyFields, isActive: z.boolean() })
  .partial();
export type PropertyUpdate = z.input<typeof propertyUpdateSchema>;

// ---------- Phòng ----------
const roomFields = {
  /** Chỉ có tác dụng khi tòa bật cả thuê ngày và thuê tháng (effectiveRentalMode). */
  rentalMode: z.enum(RENTAL_MODES, { error: 'Chọn hình thức cho thuê' }),
  name: z.string().trim().min(1, 'Vui lòng nhập số phòng').max(40),
  floor: optionalInt(-5, 200),
  capacity: optionalInt(1, 50),
  basePrice: z.number().int().min(0).nullish(),
  wifiName: clearableText(60),
  wifiPassword: clearableText(60),
  doorCode: clearableText(60),
  washerFloor: optionalInt(-5, 200),
  dryerFloor: optionalInt(-5, 200),
  notes: clearableText(2000),
  extraInfo: extraInfoSchema,
  sortOrder: z.number().int(),
};

export const roomInputSchema = z.object({
  ...roomFields,
  rentalMode: roomFields.rentalMode.default('flexible'),
  propertyId: z.uuid(),
  extraInfo: extraInfoSchema.default([]),
  sortOrder: roomFields.sortOrder.default(0),
});
export type RoomInput = z.input<typeof roomInputSchema>;

export const bulkRoomsSchema = z.strictObject({
  propertyId: z.uuid(),
  prefix: z.string().trim().max(36, 'Tiền tố tối đa 36 ký tự'),
  firstFloor: z.number().int().min(1).max(99),
  floors: z.number().int().min(1).max(99),
  roomsPerFloor: z.number().int().min(1).max(99),
}).refine((input) => input.firstFloor + input.floors <= 100, 'Số tầng cuối không được vượt quá 99');
export type BulkRoomsInput = z.infer<typeof bulkRoomsSchema>;

export const roomDeleteSchema = z.object({
  mode: z.enum(['archive', 'permanent'], { error: 'Vui lòng xác nhận cách xóa phòng' }),
}).strict();
export type RoomDeleteInput = z.infer<typeof roomDeleteSchema>;

export const roomUpdateSchema = z.object({ ...roomFields, isActive: z.boolean() }).partial();
export type RoomUpdate = z.input<typeof roomUpdateSchema>;

/** Đặt danh sách kênh phòng đang bán (thay toàn bộ). */
export const roomListingsInputSchema = z.object({
  listings: z
    .array(z.object({ channelId: z.uuid(), listingRef: clearableText(500) }))
    .max(30),
});
export type RoomListingsInput = z.input<typeof roomListingsInputSchema>;

// ---------- Kênh bán ----------
const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Màu dạng #RRGGBB');
export const salesChannelInputSchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9_-]{0,29}$/, 'Mã chỉ gồm a-z, 0-9, gạch ngang, gạch dưới'),
  name: z.string().trim().min(1, 'Nhập tên kênh').max(60),
  iconKey: z.enum(CHANNEL_ICON_KEYS),
  color: hexColor,
  isOta: z.boolean().default(false),
  sortOrder: z.number().int().default(0),
});
export type SalesChannelInput = z.input<typeof salesChannelInputSchema>;

export const salesChannelUpdateSchema = salesChannelInputSchema
  .omit({ code: true })
  .extend({ isActive: z.boolean() })
  .partial();
export type SalesChannelUpdate = z.input<typeof salesChannelUpdateSchema>;

/** Chủ đầu tư bật/tắt kênh dùng cho khách hàng của mình. */
export const tenantChannelsInputSchema = z.object({
  enabledChannelIds: z.array(z.uuid()).max(50),
});
export type TenantChannelsInput = z.input<typeof tenantChannelsInputSchema>;

// ---------- iCal ----------
export const icalFeedInputSchema = z.object({
  channelId: z.uuid(),
  url: z.url({ protocol: /^https?$/, message: 'Link iCal phải bắt đầu bằng http(s)://' }),
});
export type IcalFeedInput = z.input<typeof icalFeedInputSchema>;

// ---------- Booking ----------
const MAX_STAY_NIGHTS = 365;
const guestEmail = z
  .union([z.literal(''), emailSchema])
  .nullish()
  .transform((v) => (v === '' ? null : v));

export const guestQuerySchema = z.strictObject({
  status: z.enum(['current', 'upcoming', 'past', 'all']).default('current'),
});
export type GuestQuery = z.infer<typeof guestQuerySchema>;

const documentDate = isoDateSchema.refine((value) => value >= '1000-01-01', 'Năm không hợp lệ').nullable();
const visaFields = {
  visaNumber: z.string().trim().max(80),
  visaExpiry: documentDate,
};
const visaRecordSchema = z.strictObject({ ...visaFields, imageId: z.uuid().optional() });
export type VisaRecord = z.infer<typeof visaRecordSchema>;

const residentFields = {
  documents: z.partialRecord(z.enum(documentKinds), z.uuid()).optional(),
  name: z.string().trim().min(1, 'Nhập họ tên người lưu trú').max(120),
  registeredOn: documentDate,
  registeredUntil: documentDate,
};
export const residentsSchema = z.array(z.discriminatedUnion('type', [
  z.strictObject({ ...residentFields, type: z.literal('vietnamese') }),
  z.strictObject({
    ...residentFields, type: z.literal('foreign'),
    ...visaFields,
    visaHistory: z.array(visaRecordSchema).optional(),
  }),
]).refine((person) => !person.registeredOn || !person.registeredUntil || person.registeredUntil >= person.registeredOn, {
  message: 'Hạn đăng ký không được trước ngày đăng ký', path: ['registeredUntil'],
})).max(100);
export type Resident = z.infer<typeof residentsSchema>[number];

const localDateTimeSchema = z.string().refine(isValidLocalDateTime, 'Giờ không hợp lệ (YYYY-MM-DDTHH:mm)');

/**
 * Lượt thuê giờ: giờ nhận và giờ trả theo giờ địa phương. `combo` là tên combo đã chọn, lưu lại để xem về sau
 * (sửa combo của tòa không đổi booking cũ); null = tự chọn giờ.
 */
export const bookingHourlySchema = z.strictObject({
  start: localDateTimeSchema,
  end: localDateTimeSchema,
  combo: clearableText(60).transform((value) => value ?? null),
})
  .refine((stay) => stay.end > stay.start, { path: ['end'], message: 'Giờ trả phải sau giờ nhận' })
  .refine((stay) => stay.end <= stay.start || diffMinutes(stay.start, stay.end) >= MIN_HOURLY_MINUTES, {
    path: ['end'], message: `Lượt thuê giờ dài ít nhất ${MIN_HOURLY_MINUTES} phút`,
  })
  .refine((stay) => diffMinutes(stay.start, stay.end) <= MAX_HOURLY_MINUTES, {
    path: ['end'], message: 'Thuê giờ tối đa 24 giờ. Ở lâu hơn thì tạo booking theo đêm.',
  });
export type BookingHourlyInput = z.input<typeof bookingHourlySchema>;

const bookingFields = {
  residents: residentsSchema.optional(),
  requestId: z.uuid().optional(),
  roomId: z.uuid(),
  kind: z.enum(BOOKING_KINDS).exclude(['monthly']),
  /** Bắt buộc với đặt phòng (reservation). */
  channelId: z.uuid().nullish(),
  /** Mã đặt phòng trên kênh bán (OTA), dùng để đối soát và chống nhập trùng. */
  externalRef: clearableText(60).transform((v) => (typeof v === 'string' ? v.toUpperCase() : v)),
  checkIn: isoDateSchema,
  checkOut: isoDateSchema,
  arrivalTime: timeSchema.nullish(),
  departureTime: timeSchema.nullish(),
  guestName: clearableText(120),
  guestPhone: clearableText(30),
  guestEmail,
  adults: z.number().int().min(0).max(50),
  children: z.number().int().min(0).max(50),
  /**
   * total: nhập tổng tiền (totalAmount).
   * per_night: nhập giá mỗi đêm (nightlyRate), API tự tính totalAmount = giá × số đêm.
   */
  rateMode: z.enum(RATE_MODES),
  nightlyRate: money.nullish(),
  totalAmount: money,
  notes: clearableText(2000),
  /**
   * Chỉ có ở lượt thuê giờ. API tự tính ngày đến (ngày nhận) và ngày đi (hôm sau) từ giờ nhận,
   * nên ngày gửi kèm không cần khớp.
   */
  hourly: bookingHourlySchema.nullish(),
};

/** Lượt thuê giờ là đặt phòng nhập tổng tiền. */
function validHourly(b: { hourly?: unknown; kind?: string; rateMode?: string }) {
  return !b.hourly || ((b.kind ?? 'reservation') === 'reservation' && (b.rateMode ?? 'total') === 'total');
}
const hourlyMessage = { path: ['hourly'], message: 'Lượt thuê giờ là đặt phòng, nhập theo tổng tiền' };

function validStay(b: { checkIn?: string; checkOut?: string }) {
  return !b.checkIn || !b.checkOut || b.checkOut > b.checkIn;
}
const stayMessage = { path: ['checkOut'], message: 'Ngày đi phải sau ngày đến' };

export const bookingInputSchema = z
  .object({
    ...bookingFields,
    kind: bookingFields.kind.default('reservation'),
    adults: bookingFields.adults.default(1),
    children: bookingFields.children.default(0),
    rateMode: bookingFields.rateMode.default('total'),
    totalAmount: money.default(0),
  })
  .refine(validStay, stayMessage)
  .refine((b) => diffDays(b.checkIn, b.checkOut) <= MAX_STAY_NIGHTS, {
    path: ['checkOut'],
    message: `Tối đa ${MAX_STAY_NIGHTS} đêm`,
  })
  .refine((b) => b.kind !== 'block' || !b.residents?.length, 'Lịch khóa không có người lưu trú')
  .refine((b) => b.kind === 'block' || !!b.guestName, {
    path: ['guestName'],
    message: 'Vui lòng nhập tên khách',
  })
  .refine((b) => b.kind === 'block' || !!b.channelId, {
    path: ['channelId'],
    message: 'Chọn kênh bán',
  })
  .refine((b) => b.rateMode !== 'per_night' || b.nightlyRate != null, {
    path: ['nightlyRate'],
    message: 'Nhập giá mỗi đêm',
  })
  .refine(validHourly, hourlyMessage);
export type BookingInput = z.input<typeof bookingInputSchema>;

export const bookingUpdateSchema = z
  .object(bookingFields)
  .omit({ kind: true })
  .partial()
  .extend({
    /** Số phiên bản lúc mở form; khác với database nghĩa là người khác vừa sửa. */
    version: z.number().int().min(1),
  })
  .refine(validStay, stayMessage)
  .refine((b) => b.rateMode !== 'per_night' || b.nightlyRate !== null, {
    path: ['nightlyRate'],
    message: 'Nhập giá mỗi đêm',
  })
  .refine(validHourly, hourlyMessage);
export type BookingUpdate = z.input<typeof bookingUpdateSchema>;

/** Xóa (hủy) booking: lý do không bắt buộc. */
export const bookingReasonSchema = z.object({
  reason: clearableText(500),
});
export type BookingReason = z.input<typeof bookingReasonSchema>;

export const bookingClosureSchema = z.object({ closed: z.boolean() });
export type BookingClosureInput = z.input<typeof bookingClosureSchema>;

const meter = z.number().int('Chỉ số điện phải là số nguyên').min(0, 'Chỉ số điện không được âm')
  .max(999_999_999, 'Chỉ số điện quá lớn');
const waterMeter = z.number().int('Chỉ số nước phải là số nguyên').min(0, 'Chỉ số nước không được âm')
  .max(999_999_999, 'Chỉ số nước quá lớn');
const people = z.number().int().min(1, 'Cần ít nhất một người ở').max(50, 'Tối đa 50 người');
const pricesSchema = z.strictObject({
  rent: leaseMoney,
  ...utilityFields,
  discount: leaseMoney,
  // Ứng dụng cũ không gửi hai trường này: máy chủ giữ giá trị đang lưu.
  /** Nước tính theo chỉ số đồng hồ: waterRate là giá mỗi m³. */
  waterMetered: z.boolean().optional(),
  otherFees: leaseFeesSchema.optional(),
}).refine(waterModeValid, waterModeError);
export type LeasePrices = z.infer<typeof pricesSchema>;

const contactSchema = z.strictObject({
  guestName: z.string().trim().min(1, 'Nhập họ tên người thuê').max(120),
  guestPhone: z.string().trim().min(1, 'Nhập số điện thoại').max(30),
  whatsapp: z.string().trim().max(60),
  people,
  occupants: z.array(z.strictObject({
    name: z.string().trim().min(1, 'Nhập tên người ở').max(120),
    phone: z.string().trim().max(30),
    notes: z.string().trim().max(500),
  })).max(50),
  notes: z.string().trim().max(2000),
}).refine((contact) => contact.occupants.length <= contact.people, {
  message: 'Danh sách người ở vượt quá số người đã khai báo',
});
export type LeaseContact = z.infer<typeof contactSchema>;

const leaseDate = isoDateSchema.refine((date) => date >= '1000-01-01' && date < '9999-01-01', 'Năm không hợp lệ');
export const leaseInputSchema = z.strictObject({
  deposit: leaseMoney.optional(),
  residents: residentsSchema.optional(),
  roomId: z.uuid('Chọn phòng cho thuê'),
  checkIn: leaseDate,
  checkOut: leaseDate,
  contact: contactSchema,
  prices: pricesSchema,
  initialMeter: meter,
  /** Chỉ số nước lúc bàn giao, dùng khi nước tính theo đồng hồ. Mặc định 0. */
  initialWater: waterMeter.optional(),
}).refine(validStay, stayMessage).refine((input) => diffDays(input.checkIn, input.checkOut) <= 3660, {
  message: 'Tối đa 10 năm mỗi lần ký',
});
export type LeaseInput = z.infer<typeof leaseInputSchema>;

const version = z.number().int().positive();
const paymentMethod = z.enum(PAYMENT_METHODS, { error: 'Chọn phương thức thanh toán' });
const bankAccountSchema = z.strictObject({
  bank: z.string().trim().min(1, 'Nhập tên ngân hàng').max(80),
  number: z.string().trim().regex(/^[A-Za-z0-9-]{1,40}$/, 'Số tài khoản phải gồm chữ, số hoặc dấu gạch ngang'),
  beneficiary: z.string().trim().min(1, 'Nhập tên người thụ hưởng').max(120),
});
export const paymentOptionSchema = z.strictObject({
  method: paymentMethod,
  label: z.string().trim().min(1, 'Nhập tên phương thức').max(60),
  account: bankAccountSchema.optional(),
}).refine((option) => (option.method === 'transfer') === !!option.account, {
  message: 'Chỉ chuyển khoản mới cần đầy đủ thông tin tài khoản nhận',
});
export type PaymentOptionInput = z.infer<typeof paymentOptionSchema>;
// Ô datetime-local có thể trả về năm 0026 khi người dùng mới nhập hai chữ số.
export const leasePaymentTimeSchema = z.iso.datetime({ error: 'Thời điểm thanh toán không hợp lệ' })
  .refine((iso) => iso >= '1000-01-01', 'Nhập đủ 4 chữ số của năm thanh toán, ví dụ 2026.');

const paymentLineSchema = z.strictObject({
  method: paymentMethod,
  paidAt: leasePaymentTimeSchema.optional(),
  optionId: z.uuid().optional(),
  amount: money.positive('Nhập số tiền cho từng phương thức').max(99_999_999_999_999, 'Số tiền quá lớn'),
  reference: z.string().trim().max(160, 'Mã giao dịch hoặc ghi chú tối đa 160 ký tự').optional(),
}).refine((line) => line.method !== 'transfer' || !!line.optionId, {
  message: 'Chọn tài khoản nhận chuyển khoản',
});
export type PaymentLineInput = z.infer<typeof paymentLineSchema>;

const checkoutFeeSchema = z.enum(['daily', 'full']);
export const checkoutFeesSchema = z.strictObject({ water: checkoutFeeSchema, service: checkoutFeeSchema });
export type CheckoutFees = z.infer<typeof checkoutFeesSchema>;
const checkoutExtrasSchema = z.strictObject({
  damage: leaseMoney, cleaning: leaseMoney, note: z.string().trim().max(500),
});
export type CheckoutExtras = z.infer<typeof checkoutExtrasSchema>;
const refundSchema = z.strictObject({
  method: z.enum(['cash', 'transfer']), reference: z.string().trim().max(160).optional(),
});
export type LeaseRefund = z.infer<typeof refundSchema>;

const invoiceKey = { start: leaseDate, opening: z.boolean().optional() };
export const leaseChangeSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('residents'), version, residents: residentsSchema }),
  // Gửi checkIn khác ngày hiện tại (kèm checkOut) để sửa ngày nhập nhầm: mọi kỳ thu được lập lại từ đầu.
  // Chỉ gửi checkOut để dời ngày trả: giữ các kỳ trước ngày mới. API cũ từ chối khi thiếu checkIn.
  z.strictObject({
    action: z.literal('edit'), version, contact: contactSchema, initialMeter: meter, prices: pricesSchema,
    initialWater: waterMeter.optional(),
    residents: residentsSchema.optional(), checkIn: leaseDate.optional(), checkOut: leaseDate.optional(),
  }).refine((input) => !input.checkIn || !!input.checkOut, {
    path: ['checkOut'], message: 'Nhập cả ngày bắt đầu và ngày trả phòng',
  }).refine(validStay, { path: ['checkOut'], message: 'Ngày trả phòng phải sau ngày bắt đầu' })
    .refine((input) => !input.checkIn || !input.checkOut || diffDays(input.checkIn, input.checkOut) <= 3660, {
      path: ['checkOut'], message: 'Tối đa 10 năm mỗi lần ký',
    }),
  z.strictObject({ action: z.literal('extend'), version, checkOut: leaseDate, prices: pricesSchema }),
  z.strictObject({ action: z.literal('advance'), version, from: leaseDate, deposit: leaseMoney }),
  z.strictObject({ action: z.literal('shorten'), version, checkOut: leaseDate, fees: checkoutFeesSchema.optional() }),
  z.strictObject({ action: z.literal('prices'), version, ...invoiceKey, prices: pricesSchema, people }),
  z.strictObject({
    action: z.literal('bill'), version, ...invoiceKey, endMeter: meter, prices: pricesSchema, people,
    /** Bắt buộc khi kỳ tính nước theo đồng hồ. */
    endWater: waterMeter.optional(),
    extras: checkoutExtrasSchema.optional(),
  }),
  z.strictObject({
    action: z.literal('sent'), version, ...invoiceKey,
    language: z.enum(INVOICE_LANGUAGES, { error: 'Chọn ngôn ngữ hóa đơn' }),
  }),
  z.strictObject({ action: z.literal('confirm'), version, ...invoiceKey }),
  // Xóa hóa đơn đã lập nhưng chưa thu: kỳ quay về chưa lập hóa đơn.
  z.strictObject({ action: z.literal('unbill'), version, ...invoiceKey }),
  z.strictObject({
    action: z.literal('installment'), version, ...invoiceKey,
    paidAt: leasePaymentTimeSchema.optional(),
    lines: z.array(paymentLineSchema).min(1).max(20, 'Tối đa 20 khoản cho mỗi lần thu'),
  }),
  z.strictObject({
    action: z.literal('payment'), version, ...invoiceKey,
    paidAt: leasePaymentTimeSchema.optional(),
    lines: z.array(paymentLineSchema).max(20, 'Tối đa 20 khoản cho mỗi lần thu'),
    acceptShortfall: z.literal(true).optional(),
    surplus: z.enum(['accept', 'return', 'carry']).optional(),
    refund: refundSchema.optional(),
  }),
  z.strictObject({ action: z.literal('undoPayment'), version, ...invoiceKey }),
  z.strictObject({ action: z.literal('cancel'), version, reason: z.string().trim().max(500) }),
]);
export type LeaseChange = z.infer<typeof leaseChangeSchema>;

export const leasePaymentsQuerySchema = z.strictObject({
  month: z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/, 'Tháng không hợp lệ'),
  propertyId: z.uuid().optional(),
});
export type LeasePaymentsQuery = z.infer<typeof leasePaymentsQuerySchema>;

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

/** Tìm phòng trống: khoảng lưu trú [checkIn, checkOut), tối đa như một hợp đồng thuê tháng. */
export const MAX_AVAILABILITY_NIGHTS = 3660;
export const availabilityQuerySchema = z
  .object({
    checkIn: isoDateSchema,
    checkOut: isoDateSchema,
    propertyId: z.uuid().optional(),
  })
  .refine((q) => q.checkOut > q.checkIn, { path: ['checkOut'], message: 'Ngày đi phải sau ngày đến' })
  .refine((q) => diffDays(q.checkIn, q.checkOut) <= MAX_AVAILABILITY_NIGHTS, {
    path: ['checkOut'],
    message: `Tối đa ${MAX_AVAILABILITY_NIGHTS} đêm`,
  });
export type AvailabilityQuery = z.infer<typeof availabilityQuerySchema>;

export const bookingListQuerySchema = z.object({
  from: isoDateSchema,
  to: isoDateSchema,
  propertyId: z.uuid().optional(),
  channelId: z.uuid().optional(),
  q: z.string().trim().max(100).optional(),
});
export type BookingListQuery = z.infer<typeof bookingListQuerySchema>;

// ---------- Người dùng ----------
const assignedProperties = z.array(z.uuid().toLowerCase()).transform((ids) => [...new Set(ids)].sort());

export const userInputSchema = z.object({
  email: emailSchema,
  fullName: z.string().trim().min(1, 'Vui lòng nhập họ tên').max(120),
  password: z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự').max(128),
  role: z.enum(TENANT_ROLES),
  /** Tòa được vận hành. */
  propertyIds: assignedProperties.default([]),
  /** Tòa chỉ được xem lịch. */
  viewPropertyIds: assignedProperties.default([]),
});
export type UserInput = z.input<typeof userInputSchema>;

/** Gửi đủ hai danh sách để phân lại tòa, tránh thu hồi nhầm khi thiếu trường. */
export const userUpdateSchema = z.strictObject({
  fullName: userInputSchema.shape.fullName,
  email: emailSchema,
  role: z.enum(['manager', 'staff'], { error: 'Chỉ chọn quản lý tòa hoặc lễ tân' }),
  propertyIds: assignedProperties,
  viewPropertyIds: assignedProperties,
}).refine((u) => u.propertyIds.length + u.viewPropertyIds.length > 0, {
  path: ['propertyIds'],
  message: 'Quản lý / lễ tân cần được gán ít nhất một tòa',
}).refine((u) => !u.propertyIds.some((id) => u.viewPropertyIds.includes(id)), {
  path: ['viewPropertyIds'],
  message: 'Mỗi tòa chỉ được chọn một mức quyền',
});
export type UserUpdate = z.infer<typeof userUpdateSchema>;

const validUserGrants = (input: Pick<z.output<typeof userInputSchema>, 'role' | 'propertyIds' | 'viewPropertyIds'>) =>
  input.role === 'owner'
    ? !input.propertyIds.length && !input.viewPropertyIds.length
    : input.propertyIds.length + input.viewPropertyIds.length > 0 &&
      !input.propertyIds.some((id) => input.viewPropertyIds.includes(id));
const grantMessage = 'Chủ đầu tư có quyền trên mọi tòa. Nhân viên cần ít nhất một tòa và mỗi tòa chỉ có một mức quyền.';
export const adminUserInputSchema = userInputSchema.strict().refine(validUserGrants, grantMessage);
export const adminUserUpdateSchema = z.strictObject({
  ...userUpdateSchema.shape,
  role: userInputSchema.shape.role,
}).refine(validUserGrants, grantMessage);
export type AdminUserUpdate = z.infer<typeof adminUserUpdateSchema>;
export const userActiveSchema = z.strictObject({ isActive: z.boolean() });
export const loginHistorySchema = z.strictObject({ before: z.coerce.number().int().positive().optional() });
export type LoginHistoryQuery = z.output<typeof loginHistorySchema>;
export const revokeSessionsSchema = z.union([
  z.strictObject({ sessionId: z.uuid() }),
  z.strictObject({ all: z.literal(true) }),
]);
export type RevokeSessionsInput = z.output<typeof revokeSessionsSchema>;
export const resetPasswordSchema = z.strictObject({ password: userInputSchema.shape.password });
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const deletedBookingsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type DeletedBookingsQuery = z.infer<typeof deletedBookingsQuerySchema>;

// ---------- Quản trị hệ thống: gói dịch vụ ----------
const planLimit = z.number().int('Giới hạn phải là số nguyên').min(1, 'Giới hạn ít nhất là 1').max(100_000, 'Giới hạn quá lớn').nullable();
export const planInputSchema = z.strictObject({
  name: z.string().trim().min(1, 'Nhập tên gói').max(60),
  description: z.string().trim().max(500).default('').transform((value) => value || null),
  priceMonthly: money.max(999_999_999, 'Giá quá lớn'),
  /** Giá mỗi tháng khi trả trước 12 tháng; null là chỉ bán theo tháng. */
  priceYearlyMonthly: money.max(999_999_999, 'Giá quá lớn').nullable().default(null),
  /** null là không giới hạn. */
  maxProperties: planLimit,
  maxRooms: planLimit,
  maxUsers: planLimit,
  isActive: z.boolean().default(true),
  /** Hiện trên trang Báo giá của landing; gói ngừng bán thì không hiện dù bật. */
  showOnLanding: z.boolean().default(false),
  /** Gói đề xuất, làm nổi bật trên landing. Mỗi lúc chỉ một gói; chọn gói mới thì bỏ gói cũ. */
  isFeatured: z.boolean().default(false),
}).refine((plan) => plan.priceYearlyMonthly === null || plan.priceYearlyMonthly <= plan.priceMonthly, {
  path: ['priceYearlyMonthly'],
  message: 'Giá khi trả theo năm không được cao hơn giá tháng',
});
export type PlanInput = z.input<typeof planInputSchema>;

const subscriptionNote = z.string().trim().max(500).default('').transform((value) => value || null);
const trialNeedsExpiry = {
  check: (input: { isTrial: boolean; expiresOn: string | null }) => !input.isTrial || input.expiresOn !== null,
  message: { path: ['expiresOn'], message: 'Dùng thử cần có ngày hết hạn' },
};

// ---------- Quản trị hệ thống: khách hàng (tenant) ----------
export const tenantInputSchema = z.object({
  name: z.string().trim().max(120).optional(),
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
  planId: z.uuid('Chọn gói dịch vụ'),
  /** Ngày cuối được dùng, tính đến hết ngày. null là không hết hạn. */
  expiresOn: isoDateSchema.nullable(),
  isTrial: z.boolean(),
}).refine(trialNeedsExpiry.check, trialNeedsExpiry.message);
export type TenantInput = z.input<typeof tenantInputSchema>;

/** Gia hạn có thu tiền: kỳ mới nối tiếp ngày hết hạn (xem renewalPeriod). */
export const tenantRenewalSchema = z.strictObject({
  planId: z.uuid('Chọn gói dịch vụ'),
  months: z.number().int().min(1, 'Gia hạn ít nhất 1 tháng').max(36, 'Gia hạn tối đa 36 tháng'),
  amount: money.max(99_999_999_999, 'Số tiền quá lớn'),
  method: paymentMethod,
  paidOn: isoDateSchema,
  note: subscriptionNote,
});
export type TenantRenewalInput = z.input<typeof tenantRenewalSchema>;

/** Đổi gói hoặc ngày hết hạn không kèm thu tiền. */
export const tenantAdjustmentSchema = z.strictObject({
  planId: z.uuid('Chọn gói dịch vụ'),
  expiresOn: isoDateSchema.nullable(),
  isTrial: z.boolean(),
  note: z.string().trim().min(1, 'Ghi lý do điều chỉnh').max(500),
}).refine(trialNeedsExpiry.check, trialNeedsExpiry.message);
export type TenantAdjustmentInput = z.input<typeof tenantAdjustmentSchema>;

export const tenantActiveSchema = z.strictObject({
  isActive: z.boolean(),
  reason: z.string().trim().max(500).default(''),
}).refine((input) => input.isActive || input.reason.length > 0, { path: ['reason'], message: 'Ghi lý do tạm ngưng' });
export type TenantActiveInput = z.input<typeof tenantActiveSchema>;

export const subscriptionVoidSchema = z.strictObject({
  reason: z.string().trim().min(1, 'Ghi lý do hủy').max(500),
});
export type SubscriptionVoidInput = z.input<typeof subscriptionVoidSchema>;

/** Đăng nhập thay để hỗ trợ: mặc định là chủ đầu tư đang hoạt động đầu tiên. */
export const supportSessionSchema = z.strictObject({
  userId: z.uuid().optional(),
  reason: z.string().trim().min(1, 'Ghi lý do hỗ trợ').max(500),
});
export type SupportSessionInput = z.input<typeof supportSessionSchema>;
