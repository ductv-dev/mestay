import type { CheckoutExtras, CheckoutFees, HourlyCombo, LeaseDefaults, LeaseInput, LeasePrices, LeaseRefund, PaymentLineInput, PaymentOptionInput, Resident, RoomDeleteInput } from './schemas';
import type {
  AuditAction,
  BookingKind,
  ChannelIconKey,
  IcalFeedStatus,
  InvoiceLanguage,
  PaymentMethod,
  PropertyAccess,
  PropertyFeature,
  PropertyType,
  RateMode,
  RentalMode,
  Role,
  SubscriptionKind,
  SubscriptionStatus,
} from './constants';

/** Kiểu dữ liệu API trả về, dùng chung cho backend và frontend. */

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  tenantId: string | null;
  tenantName: string | null;
  homePending: boolean;
  logoId: string | null;
  propertyAccess: Record<string, PropertyAccess> | null;
  /** Gói của Home, null với quản trị hệ thống. */
  subscription: { planName: string; expiresOn: string | null; isTrial: boolean } | null;
  /** Phiên hỗ trợ: quản trị viên MeStay đang đăng nhập thay. null với phiên bình thường. */
  impersonation: { by: string; expiresAt: string } | null;
}

export interface BookingReceipt {
  bookingId: string | null;
}

export interface LoginResponse {
  accessToken: string;
  user: AuthUser;
}

export interface ExtraInfoItem {
  label: string;
  value: string;
}

// ---------- Kênh bán ----------

export interface SalesChannel {
  id: string;
  code: string;
  name: string;
  iconKey: ChannelIconKey;
  color: string;
  isOta: boolean;
  sortOrder: number;
  isActive: boolean;
}

/** Kênh kèm trạng thái bật/tắt của khách hàng đang đăng nhập. */
export interface TenantChannel extends SalesChannel {
  enabled: boolean;
}

/** Thông tin kênh rút gọn gắn kèm booking. */
export interface ChannelRef {
  id: string;
  code: string;
  name: string;
  iconKey: ChannelIconKey;
  color: string;
}

// ---------- Tòa và phòng ----------

export interface PropertySummary {
  /** Mô hình kinh doanh, dùng để gợi ý tính năng mặc định. */
  businessType: PropertyType;
  /** Tính năng tòa đang bật (thuê ngày, thuê tháng). */
  features: PropertyFeature[];
  purpose: string | null;
  id: string;
  name: string;
  signName: string | null;
  address: string | null;
  city: string;
  isActive: boolean;
  roomCount: number;
  /** Người dùng hiện tại chỉ được xem (không sửa) tòa này. */
  readOnly: boolean;
  /** Đơn giá thuê tháng mặc định (điện, nước, dịch vụ, khoản phí khác). API cũ không trả trường này. */
  leaseDefaults?: LeaseDefaults | null;
  /** Thời gian dọn phòng sau mỗi lượt (phút). API cũ không trả trường này. */
  turnoverMinutes?: number;
  /** Combo thuê giờ của tòa. API cũ không trả trường này. */
  hourlyCombos?: HourlyCombo[];
}

export interface Room {
  /** Cài đặt riêng của phòng, chỉ có tác dụng khi tòa bật cả thuê ngày và thuê tháng. */
  rentalMode: RentalMode;
  id: string;
  propertyId: string;
  name: string;
  floor: number | null;
  capacity: number | null;
  basePrice: number | null;
  wifiName: string | null;
  wifiPassword: string | null;
  doorCode: string | null;
  washerFloor: number | null;
  dryerFloor: number | null;
  notes: string | null;
  extraInfo: ExtraInfoItem[];
  isActive: boolean;
  sortOrder: number;
}

export interface PropertyDetail extends PropertySummary {
  mapUrl: string | null;
  phone: string | null;
  checkInTime: string;
  checkOutTime: string;
  gateCode: string | null;
  lobbyWifiName: string | null;
  lobbyWifiPassword: string | null;
  parkingNote: string | null;
  notes: string | null;
  extraInfo: ExtraInfoItem[];
  sortOrder: number;
  rooms: Room[];
}

export interface IcalFeed {
  id: string;
  roomId: string;
  channel: ChannelRef;
  url: string;
  isActive: boolean;
  lastSyncedAt: string | null;
  lastStatus: IcalFeedStatus;
  lastError: string | null;
}

export interface RoomListing {
  channel: ChannelRef;
  listingRef: string | null;
}

export interface RoomDeletionCheck {
  mode: RoomDeleteInput['mode'] | 'blocked';
  bookings: Pick<Booking, 'id' | 'kind' | 'guestName' | 'checkIn' | 'checkOut'>[];
}

export interface BulkRoomsResult {
  created: number;
  skipped: number;
}

export interface RoomDetail extends Room {
  propertyName: string;
  propertyActive: boolean;
  /** Tính năng của tòa chứa phòng, để tính hình thức phòng nhận được. */
  propertyFeatures: PropertyFeature[];
  /** Link iCal để dán vào Airbnb/Booking/Agoda (kênh đó sẽ kéo lịch của phòng này). */
  exportUrl: string;
  feeds: IcalFeed[];
  /** Kênh phòng đang bán, dùng để nhắc khóa lịch. */
  listings: RoomListing[];
  readOnly: boolean;
}

// ---------- Booking ----------

/** Việc khóa lịch trên một kênh khác cho một booking. */
export interface BookingClosure {
  channel: ChannelRef;
  closedAt: string | null;
  closedByName: string | null;
  reopenedAt: string | null;
}

/** Giờ nhận, giờ trả của lượt thuê giờ: giờ địa phương 'YYYY-MM-DDTHH:mm'. */
export interface BookingHourly {
  start: string;
  end: string;
  /** Tên combo lúc đặt; null = tự chọn giờ. */
  combo: string | null;
}

export interface Booking {
  /** Chỉ có ở lượt thuê giờ. API cũ không trả trường này (coi như theo đêm). */
  hourly?: BookingHourly | null;
  id: string;
  propertyId: string;
  propertyName: string;
  roomId: string;
  roomName: string;
  kind: BookingKind;
  channel: ChannelRef | null;
  externalRef: string | null;
  checkIn: string;
  checkOut: string;
  nights: number;
  arrivalTime: string | null;
  departureTime: string | null;
  guestName: string | null;
  guestPhone: string | null;
  guestEmail: string | null;
  adults: number;
  children: number;
  rateMode: RateMode;
  nightlyRate: number | null;
  totalAmount: number;
  notes: string | null;
  deletedAt: string | null;
  deleteReason: string | null;
  createdByName: string | null;
  updatedByName: string | null;
  version: number;
  /** true nếu booking được kéo về từ iCal của OTA. */
  imported: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BookingDetail extends Booking {
  readOnly: boolean;
  /** Gồm lịch sử visa của từng người trong lượt ở, chỉ trả cho người được vận hành tòa. */
  residents?: Resident[];
  closures: BookingClosure[];
  /** Booking khác (phòng khác) dùng chung mã đặt phòng của cùng kênh. */
  sameRefRooms: string[];
}

export interface AuditLogEntry {
  id: number;
  action: AuditAction | string;
  actorName: string;
  actorRole: string;
  changes: Record<string, [unknown, unknown]> | null;
  createdAt: string;
}

export interface DeletedBooking extends Booking {
  deletedByName: string | null;
}

// ---------- Lịch ----------

export interface CalendarRoom {
  /** Hình thức phòng nhận được, đã tính cài đặt của tòa (effectiveRentalMode). */
  rentalMode: RentalMode;
  id: string;
  name: string;
  floor: number | null;
}

/** Cài đặt thuê giờ của tòa, chỉ có khi tòa bật thuê giờ. */
export interface HourlySettings {
  combos: HourlyCombo[];
  turnoverMinutes: number;
  checkInTime: string;
  checkOutTime: string;
}

export interface CalendarProperty {
  id: string;
  name: string;
  readOnly: boolean;
  rooms: CalendarRoom[];
  /** Tính năng của tòa. API cũ không trả trường này. */
  features?: PropertyFeature[];
  /** null khi tòa không bật thuê giờ. API cũ không trả trường này. */
  hourly?: HourlySettings | null;
}

export interface CalendarBooking {
  id: string;
  roomId: string;
  kind: BookingKind;
  channel: ChannelRef | null;
  checkIn: string;
  checkOut: string;
  guestName: string | null;
  hasConflict: boolean;
  /** Còn kênh chưa khóa lịch. */
  pendingClosures: number;
  /** Kỳ thuê tháng sớm nhất cần lập hóa đơn, xác nhận hoặc thu thêm. */
  leaseReminder: { date: string; stage: 'billing' | 'confirmation' | 'payment' } | null;
  /** Giờ địa phương 'YYYY-MM-DDTHH:mm' lượt bắt đầu chiếm phòng, trả phòng và dọn xong. API cũ không trả các trường này. */
  startsAt?: string;
  endsAt?: string;
  blockedUntil?: string;
  hourly?: BookingHourly | null;
}

/** Phòng còn trống trong cả khoảng ngày đã tìm. */
export interface AvailableRoom {
  id: string;
  name: string;
  floor: number | null;
  capacity: number | null;
  basePrice: number | null;
  /** Hình thức phòng nhận được, đã tính cài đặt của tòa (effectiveRentalMode). */
  rentalMode: RentalMode;
}

export interface AvailabilityProperty {
  id: string;
  name: string;
  readOnly: boolean;
  /** Số phòng đang hoạt động của tòa. */
  roomCount: number;
  rooms: AvailableRoom[];
}

export interface AvailabilityResponse {
  checkIn: string;
  checkOut: string;
  nights: number;
  /** Tổng số phòng đang hoạt động trong phạm vi tìm. */
  roomCount: number;
  /** Tòa đang hoạt động có phòng, theo thứ tự hiển thị; tòa hết phòng có `rooms` rỗng. */
  properties: AvailabilityProperty[];
}

export interface CalendarResponse {
  from: string;
  to: string;
  properties: CalendarProperty[];
  bookings: CalendarBooking[];
}

export interface LeaseSummary {
  id: string;
  roomId: string;
  roomName: string;
  propertyId: string;
  propertyName: string;
  guestName: string;
  guestPhone: string;
  checkIn: string;
  checkOut: string;
  rent: number;
  nextDue: string | null;
  firstUnsettled: string | null;
  unpaidAmount: number;
  unpaidCount: number;
  pendingCount: number;
  dueCount: number;
}

export interface InvoiceHeader {
  number: string;
  issuedOn: string | null;
  propertyName: string;
  roomName: string;
  guestName: string;
}

export interface PaymentOption extends PaymentOptionInput {
  id: string;
}

/** Thời điểm thực nhận được lưu trên giao dịch (Installment hoặc lần tất toán). */
export interface PaymentLine extends Omit<PaymentLineInput, 'paidAt'> {
  label?: string;
  account?: PaymentOptionInput['account'];
}

export interface Installment {
  paidAt: string;
  collectedBy: string;
  lines: PaymentLine[];
  received: number;
  advance: boolean;
}

export interface LeaseCollection {
  refund?: LeaseRefund;
  /** Tiền lẻ đã bỏ qua khi tất toán, không cộng vào thực thu. */
  waived?: number;
  lines: PaymentLine[];
  received: number;
  returned: number;
  forwarded: number;
  retained: number;
}

export interface LeaseSettlement {
  depositCharge?: number;
  depositUsed?: number;
  credit: number;
  collection: LeaseCollection | null;
  paymentMethod: PaymentMethod | null;
  paymentReference: string | null;
  collectedBy: string | null;
}

export interface LeasePayment extends InvoiceHeader, LeaseSettlement {
  stage: 'advance' | 'partial' | 'final';
  opening: boolean;
  rentPeriod: LeaseDates | null;
  start: string;
  lastDay: string;
  total: number;
  paidAt: string;
}

export interface LeaseDates {
  start: string;
  end: string;
  fullEnd: string;
}

export interface LeaseBillingDates extends LeaseDates {
  opening?: boolean;
  rentPeriod?: LeaseDates | null;
  fees?: CheckoutFees | null;
}

export interface LeasePeriod extends LeaseSettlement, LeaseBillingDates {
  installments?: Installment[];
  extras?: CheckoutExtras | null;
  prices: LeasePrices;
  monthlyPrices: LeasePrices | null;
  people: number;
  startMeter: number | null;
  endMeter: number | null;
  /**
   * Chỉ số nước (m³) khi kỳ tính nước theo đồng hồ. Kỳ chưa lập: số đầu kỳ dự kiến.
   * Kỳ không tính theo đồng hồ lưu null. API cũ không trả hai trường này.
   */
  startWater?: number | null;
  endWater?: number | null;
  total: number | null;
  invoice: InvoiceHeader | null;
  invoiceLanguage: InvoiceLanguage | null;
  sentAt: string | null;
  confirmedAt: string | null;
  paidAt: string | null;
}

export interface LeaseDetail extends LeaseInput {
  advanceFrom: string | null;
  depositHeld: number;
  canExtend: boolean;
  id: string;
  propertyId: string;
  version: number;
  roomName: string;
  propertyName: string;
  readOnly: boolean;
  anchorDay: number;
  periods: LeasePeriod[];
}

export interface GuestStay {
  bookingId: string;
  propertyId: string;
  propertyName: string;
  roomId: string;
  roomName: string;
  kind: 'monthly' | 'reservation';
  checkIn: string;
  checkOut: string;
  name: string;
  phone: string | null;
  type: Resident['type'] | null;
  registeredOn: string | null;
  registeredUntil: string | null;
  visaExpiry: string | null;
  readOnly: boolean;
}

// ---------- Báo cáo ----------

export interface RevenueDay {
  date: string;
  revenue: number;
  roomNights: number;
}

export interface RevenueBreakdown {
  key: string;
  label: string;
  color?: string;
  revenue: number;
  roomNights: number;
  /** Phần doanh thu từ lượt thuê giờ (đã gồm trong revenue). */
  hourlyRevenue?: number;
}

/** Doanh thu một tòa kèm công suất và giá trung bình của riêng tòa đó. */
export interface PropertyRevenue extends RevenueBreakdown {
  /** Số đêm phòng có thể bán: phòng đang dùng × số ngày (0 nếu tòa tạm dừng). */
  roomNightsAvailable: number;
  /** Công suất phòng, 0..1 */
  occupancy: number;
  /** Giá trung bình mỗi đêm đã bán (ADR). */
  adr: number;
}

export interface RevenueReport {
  from: string;
  to: string;
  totalRevenue: number;
  roomNightsSold: number;
  roomNightsAvailable: number;
  /** Công suất phòng, 0..1 */
  occupancy: number;
  /** Giá trung bình mỗi đêm đã bán (ADR). */
  adr: number;
  days: RevenueDay[];
  byChannel: RevenueBreakdown[];
  /** Mỗi tòa có doanh thu, cùng các tòa đang hoạt động chưa có doanh thu. */
  byProperty: PropertyRevenue[];
  /**
   * Doanh thu và số lượt thuê giờ (đã gồm trong tổng doanh thu). Lượt giờ không tính đêm phòng,
   * nên công suất và giá trung bình mỗi đêm không gồm lượt giờ. API cũ không trả các trường này.
   */
  hourlyRevenue?: number;
  hourlyCount?: number;
}

export interface StayReminder {
  amountDue?: number | null;
  bookingId: string;
  propertyName: string;
  roomName: string;
  name: string;
  kind: 'lease' | 'payment' | 'visa' | 'registration' | 'temporaryResidence';
  date: string;
}

/** Số liệu hôm nay của một tòa (trang Tổng quan, Tòa & phòng). */
export interface PropertyToday {
  propertyId: string;
  propertyName: string;
  activeRoomCount: number;
  inHouseCount: number;
  arrivals: number;
  departures: number;
  /** Số hợp đồng thuê tháng đã tới hạn mà chưa thu. */
  leasesDue: number;
}

export interface TodaySummary {
  reminders: StayReminder[];
  leasesDue: number;
  date: string;
  arrivals: Booking[];
  departures: Booking[];
  inHouseCount: number;
  activeRoomCount: number;
  openConflicts: number;
  /** Booking còn kênh chưa khóa lịch (sắp tới hoặc đang ở). */
  pendingClosures: Booking[];
  /** Từng tòa đang hoạt động trong phạm vi, theo thứ tự hiển thị. */
  byProperty: PropertyToday[];
}

export interface SyncConflict {
  id: string;
  roomId: string;
  roomName: string;
  propertyName: string;
  channel: ChannelRef;
  externalUid: string;
  checkIn: string;
  checkOut: string;
  summary: string | null;
  conflictingBookingId: string | null;
  detectedAt: string;
}

// ---------- Người dùng, quản trị ----------

export interface UserPropertyGrant {
  propertyId: string;
  access: PropertyAccess;
}

export interface UserSummary {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  /** Tòa được vận hành. */
  propertyIds: string[];
  /** Tòa chỉ được xem. */
  viewPropertyIds: string[];
  lastLoginAt: string | null;
  lastActiveAt: string | null;
  online: boolean;
  lockedUntil: string | null;
}

export interface UserSession {
  id: string;
  current: boolean;
  /** Tên quản trị viên MeStay khi đây là phiên hỗ trợ (đăng nhập thay). */
  supportBy: string | null;
  online: boolean;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
}

export interface LoginHistory {
  attempts: {
    id: number;
    ip: string | null;
    userAgent: string | null;
    createdAt: string;
    success: boolean;
  }[];
  nextBefore: number | null;
}

export interface AdminUserDirectory {
  users: UserSummary[];
  properties: { id: string; name: string }[];
}

/** Gói dịch vụ. Giới hạn null là không giới hạn. */
export interface Plan {
  id: string;
  name: string;
  description: string | null;
  priceMonthly: number;
  /** Giá mỗi tháng khi trả trước 12 tháng; null là chỉ bán theo tháng. */
  priceYearlyMonthly: number | null;
  maxProperties: number | null;
  maxRooms: number | null;
  maxUsers: number | null;
  /** Ngừng bán thì không chọn được cho khách hàng mới hoặc khi đổi gói; khách đang dùng vẫn giữ. */
  isActive: boolean;
  /** Bật hiện trên landing. Chỉ hiện thật khi gói còn đang bán (`onLanding`). */
  showOnLanding: boolean;
  /** Gói đề xuất, làm nổi bật trên landing. Nhiều nhất một gói. */
  isFeatured: boolean;
  /** Số khách hàng đang dùng gói. */
  tenantCount: number;
  createdAt: string;
  updatedAt: string;
}

/** Landing có tự build lại khi gói trên trang Báo giá đổi không (`GET /admin/plans/landing`). */
export interface LandingStatus {
  autoRebuild: boolean;
}

/** Gói hiện trên trang Báo giá của landing (`GET /public/plans`), sắp theo giá. Không có dữ liệu khách hàng. */
export interface PublicPlan {
  id: string;
  name: string;
  description: string | null;
  priceMonthly: number;
  priceYearlyMonthly: number | null;
  isFeatured: boolean;
  maxProperties: number | null;
  maxRooms: number | null;
  maxUsers: number | null;
}

/** Mức đang dùng, đếm như khi kiểm tra giới hạn: tòa chưa xóa, phòng đang bán trong tòa đang hoạt động, tài khoản đang hoạt động. */
export interface PlanUsage {
  properties: number;
  rooms: number;
  users: number;
}

export interface TenantSummary {
  homePending: boolean;
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  propertyCount: number;
  roomCount: number;
  userCount: number;
  planId: string;
  planName: string;
  /** Ngày cuối được dùng (YYYY-MM-DD). null là không hết hạn. */
  expiresOn: string | null;
  isTrial: boolean;
  createdAt: string;
}

export interface TenantSubscription {
  id: string;
  kind: SubscriptionKind;
  planId: string;
  planName: string;
  startsOn: string | null;
  /** Ngày hết hạn sau lần thay đổi này. null là không hết hạn. */
  endsOn: string | null;
  months: number | null;
  amount: number;
  method: PaymentMethod | null;
  paidOn: string | null;
  note: string | null;
  createdByName: string;
  createdAt: string;
  voidedAt: string | null;
  voidedByName: string | null;
  voidReason: string | null;
}

export interface TenantDetail extends TenantSummary {
  phone: string | null;
  email: string | null;
  address: string | null;
  suspendedReason: string | null;
  plan: Plan;
  usage: PlanUsage;
  subscriptions: TenantSubscription[];
}

export interface MonthlyRevenue {
  /** 'YYYY-MM' theo ngày thu. */
  month: string;
  amount: number;
  count: number;
}

export interface RecentRenewal {
  id: string;
  tenantId: string;
  tenantName: string;
  planName: string;
  months: number;
  amount: number;
  method: PaymentMethod;
  paidOn: string;
}

/** Tổng quan quản trị hệ thống. */
export interface AdminOverview {
  tenantCount: number;
  /** Khách đang tạm ngưng, không tính vào statusCounts. */
  suspendedCount: number;
  /** Khách chưa thiết lập Home (vẫn tính trong statusCounts). */
  pendingCount: number;
  /** Khách không tạm ngưng, đếm theo trạng thái gói. */
  statusCounts: Record<SubscriptionStatus, number>;
  /** Mọi gói (kể cả không có khách), sắp theo giá. */
  plans: { planId: string; planName: string; tenantCount: number }[];
  /** Khách cần nhắc gia hạn: sắp hết hạn, quá hạn, chỉ xem, dùng thử còn dưới 14 ngày. Hết hạn sớm nhất trước. */
  attention: TenantSummary[];
  /** 12 tháng gần nhất, cũ đến mới, kể cả tháng không thu. Chỉ tính lần gia hạn chưa hủy. */
  revenue: MonthlyRevenue[];
  /** Tổng giá gói mỗi tháng của khách trả phí: có ngày hết hạn, không dùng thử, chưa chỉ xem, không tạm ngưng. */
  monthlyEstimate: number;
  /** Khách không hết hạn (không tính vào monthlyEstimate). */
  noExpiryCount: number;
  recentRenewals: RecentRenewal[];
}

/** Gói của Home đang đăng nhập, hiện cho chủ đầu tư và để nhắc gia hạn. */
export interface HomeSubscription {
  planName: string;
  priceMonthly: number;
  maxProperties: number | null;
  maxRooms: number | null;
  maxUsers: number | null;
  expiresOn: string | null;
  isTrial: boolean;
  usage: PlanUsage;
}

export interface ApiErrorBody {
  statusCode: number;
  message: string;
  issues?: { path: string; message: string }[];
}
