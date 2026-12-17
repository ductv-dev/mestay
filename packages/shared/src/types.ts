import type {
  BookingKind,
  BookingSource,
  BookingStatus,
  Channel,
  IcalFeedStatus,
  Role,
} from './constants';

/** Kiểu dữ liệu API trả về, dùng chung cho backend và frontend. */

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  tenantId: string | null;
  tenantName: string | null;
}

export interface LoginResponse {
  accessToken: string;
  user: AuthUser;
}

export interface PropertySummary {
  id: string;
  name: string;
  address: string | null;
  city: string;
  isActive: boolean;
  roomCount: number;
}

export interface RoomType {
  id: string;
  propertyId: string;
  name: string;
  capacity: number;
  baseRate: number;
}

export interface Room {
  id: string;
  propertyId: string;
  roomTypeId: string | null;
  roomTypeName: string | null;
  name: string;
  isActive: boolean;
  sortOrder: number;
}

export interface PropertyDetail extends PropertySummary {
  roomTypes: RoomType[];
  rooms: Room[];
}

export interface IcalFeed {
  id: string;
  roomId: string;
  channel: Channel;
  url: string;
  isActive: boolean;
  lastSyncedAt: string | null;
  lastStatus: IcalFeedStatus;
  lastError: string | null;
}

export interface RoomDetail extends Room {
  propertyName: string;
  /** Link iCal để dán vào Airbnb/Booking/Agoda (kênh đó sẽ kéo lịch của phòng này). */
  exportUrl: string;
  feeds: IcalFeed[];
}

export interface Booking {
  id: string;
  propertyId: string;
  propertyName: string;
  roomId: string;
  roomName: string;
  kind: BookingKind;
  source: BookingSource;
  status: BookingStatus;
  checkIn: string;
  checkOut: string;
  nights: number;
  guestName: string | null;
  guestPhone: string | null;
  guestEmail: string | null;
  guestsCount: number | null;
  totalAmount: number;
  paidAmount: number;
  notes: string | null;
  /** Mã đặt phòng trên kênh bán (OTA). */
  externalRef: string | null;
  /** true nếu booking được kéo về từ iCal của OTA. */
  imported: boolean;
  createdAt: string;
}

export interface CalendarRoom {
  id: string;
  name: string;
  roomTypeName: string | null;
}

export interface CalendarProperty {
  id: string;
  name: string;
  rooms: CalendarRoom[];
}

export interface CalendarBooking {
  id: string;
  roomId: string;
  kind: BookingKind;
  source: BookingSource;
  status: BookingStatus;
  checkIn: string;
  checkOut: string;
  guestName: string | null;
  hasConflict: boolean;
}

export interface CalendarResponse {
  from: string;
  to: string;
  properties: CalendarProperty[];
  bookings: CalendarBooking[];
}

export interface RevenueDay {
  date: string;
  revenue: number;
  roomNights: number;
}

export interface RevenueBreakdown {
  key: string;
  label: string;
  revenue: number;
  roomNights: number;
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
  bySource: RevenueBreakdown[];
  byProperty: RevenueBreakdown[];
}

export interface TodaySummary {
  date: string;
  arrivals: Booking[];
  departures: Booking[];
  inHouseCount: number;
  activeRoomCount: number;
  openConflicts: number;
}

export interface SyncConflict {
  id: string;
  roomId: string;
  roomName: string;
  propertyName: string;
  channel: Channel;
  externalUid: string;
  checkIn: string;
  checkOut: string;
  summary: string | null;
  conflictingBookingId: string | null;
  detectedAt: string;
}

export interface UserSummary {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  propertyIds: string[];
  lastLoginAt: string | null;
}

export interface TenantSummary {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  propertyCount: number;
  roomCount: number;
  createdAt: string;
}

export interface ApiErrorBody {
  statusCode: number;
  message: string;
  issues?: { path: string; message: string }[];
}
