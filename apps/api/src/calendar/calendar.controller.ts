import {
  and,
  asc,
  bookings,
  eq,
  isNotNull,
  isNull,
  leasePeriods,
  lte,
  properties,
  rooms,
  salesChannels,
  sql,
  syncConflicts,
  type Database,
} from '@mestay/db';
import {
  availabilityQuerySchema,
  dateRangeQuerySchema,
  diffDays,
  effectiveRentalMode,
  type AvailabilityQuery,
  type AvailabilityResponse,
  type CalendarBooking,
  type CalendarProperty,
  type CalendarResponse,
  type DateRangeQuery,
} from '@mestay/shared';
import { Controller, Get, Inject, Query } from '@nestjs/common';
import { hourlyOf, occupying } from '../bookings/bookings.service';
import { fromDbLocal } from '../common/local-time';
import { channelRefColumns, toChannelRef } from '../channels/channels.service';
import { AccessService } from '../common/access.service';
import { TenantUserParam } from '../common/decorators';
import type { TenantUser } from '../common/request-user';
import { ZodPipe } from '../common/zod.pipe';
import { DB } from '../db/db.module';
import { groupAvailability } from './availability';
import { periodDueDate, unsettledPeriod } from '../leases/lease-period.sql';
import { hhmm } from '../properties/properties.service';

/** Dữ liệu cho màn hình lịch tổng (phòng × ngày). */
@Controller('calendar')
export class CalendarController {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly access: AccessService,
  ) {}

  /** Dùng cho biểu mẫu ngoài lịch, không cần truy vấn booking. */
  @Get('rooms')
  async roomOptions(@TenantUserParam() user: TenantUser): Promise<CalendarProperty[]> {
    const { scope, readOnly } = await this.access.propertyAccess(user);
    return this.activeRooms(user, scope, readOnly);
  }

  /**
   * Phòng trống cho khách theo đêm trong cả khoảng [checkIn, checkOut): không có booking, lượt thuê giờ,
   * hợp đồng thuê tháng hay khóa phòng chưa xóa nào chiếm phòng từ giờ nhận ngày đến tới giờ trả ngày đi
   * (cộng thời gian dọn, như trigger tính cho booking mới). Chỉ xét phòng và tòa đang hoạt động.
   */
  @Get('availability')
  async availability(
    @TenantUserParam() user: TenantUser,
    @Query(new ZodPipe(availabilityQuerySchema)) q: AvailabilityQuery,
  ): Promise<AvailabilityResponse> {
    const { scope, readOnly } = await this.access.propertyAccess(user, q.propertyId);
    // Viết tên bảng tường minh: drizzle bỏ tiền tố bảng trong subquery.
    const checkOut = sql`least("properties"."check_out_time", "properties"."check_in_time")`;
    const busy = sql`exists (
      select 1 from ${bookings} b
      where b.tenant_id = ${user.tenantId} and b.room_id = "rooms"."id" and b.deleted_at is null
        and b.check_in <= ${q.checkOut}::date and b.check_out >= ${q.checkIn}::date - 1
        and tsrange(b.starts_at, b.blocked_until, '[)') && tsrange(
          ${q.checkIn}::date + "properties"."check_in_time",
          ${q.checkOut}::date + ${checkOut} + make_interval(mins => least("properties"."turnover_minutes"::int,
            (extract(epoch from "properties"."check_in_time" - ${checkOut}) / 60)::int)),
          '[)')
    )`;
    const rows = await this.db
      .select({
        propertyId: properties.id,
        propertyName: properties.name,
        roomId: rooms.id,
        roomName: rooms.name,
        floor: rooms.floor,
        capacity: rooms.capacity,
        basePrice: rooms.basePrice,
        rentalMode: rooms.rentalMode,
        features: properties.features,
        free: sql<boolean>`not ${busy}`,
      })
      .from(rooms)
      .innerJoin(properties, eq(properties.id, rooms.propertyId))
      .where(and(
        eq(rooms.tenantId, user.tenantId),
        eq(rooms.isActive, true),
        eq(properties.tenantId, user.tenantId),
        eq(properties.isActive, true),
        this.access.propertyCondition(properties.id, scope),
      ))
      .orderBy(asc(properties.sortOrder), asc(properties.name), asc(rooms.sortOrder), asc(rooms.name));
    return {
      checkIn: q.checkIn,
      checkOut: q.checkOut,
      nights: diffDays(q.checkIn, q.checkOut),
      roomCount: rows.length,
      properties: groupAvailability(rows, readOnly),
    };
  }

  private async activeRooms(user: TenantUser, filter: string[] | null, readOnly: Set<string>) {
    const roomRows = await this.db
      .select({
        propertyId: properties.id,
        propertyName: properties.name,
        roomId: rooms.id,
        roomName: rooms.name,
        floor: rooms.floor,
        rentalMode: rooms.rentalMode,
        features: properties.features,
        checkInTime: properties.checkInTime,
        checkOutTime: properties.checkOutTime,
        turnoverMinutes: properties.turnoverMinutes,
        hourlyCombos: properties.hourlyCombos,
      })
      .from(rooms)
      .innerJoin(properties, eq(properties.id, rooms.propertyId))
      .where(
        and(
          eq(rooms.tenantId, user.tenantId),
          eq(rooms.isActive, true),
          eq(properties.tenantId, user.tenantId),
          eq(properties.isActive, true),
          this.access.propertyCondition(properties.id, filter),
        ),
      )
      .orderBy(asc(properties.sortOrder), asc(properties.name), asc(rooms.sortOrder), asc(rooms.name));

    const propertyMap = new Map<string, CalendarProperty>();
    for (const r of roomRows) {
      let p = propertyMap.get(r.propertyId);
      if (!p) {
        p = {
          id: r.propertyId, name: r.propertyName, readOnly: readOnly.has(r.propertyId), rooms: [], features: r.features,
          hourly: r.features.includes('hourly') ? {
            combos: r.hourlyCombos, turnoverMinutes: r.turnoverMinutes,
            checkInTime: hhmm(r.checkInTime), checkOutTime: hhmm(r.checkOutTime),
          } : null,
        };
        propertyMap.set(r.propertyId, p);
      }
      p.rooms.push({ id: r.roomId, name: r.roomName, floor: r.floor, rentalMode: effectiveRentalMode(r.features, r.rentalMode) });
    }
    return [...propertyMap.values()];
  }

  @Get()
  async get(
    @TenantUserParam() user: TenantUser,
    @Query(new ZodPipe(dateRangeQuerySchema)) q: DateRangeQuery,
  ): Promise<CalendarResponse> {
    const { scope: filter, readOnly } = await this.access.propertyAccess(user, q.propertyId);
    const roomOptions = await this.activeRooms(user, filter, readOnly);

    const conflicted = this.db
      .select({ id: syncConflicts.conflictingBookingId })
      .from(syncConflicts)
      .where(and(
        eq(syncConflicts.tenantId, user.tenantId),
        isNull(syncConflicts.resolvedAt),
        isNotNull(syncConflicts.conflictingBookingId),
      ));
    // Viết tên bảng tường minh: drizzle bỏ tiền tố bảng trong subquery.
    const pendingClosures = sql<number>`(
      select count(*)::int from "booking_channel_closures" c
      where c."booking_id" = "bookings"."id" and c."closed_at" is null
    )`;
    // Chỉ lấy mốc cần xử lý đầu tiên của hợp đồng trên lịch, kể cả kỳ cũ trước ngày đang xem.
    const leaseReminder = sql<CalendarBooking['leaseReminder']>`case when ${bookings.kind} = 'monthly' then (
      select json_build_object('date', ${periodDueDate}, 'stage',
        case when ${leasePeriods.total} is null then 'billing'
             when ${leasePeriods.confirmedAt} is null then 'confirmation' else 'payment' end)
      from ${leasePeriods}
      where ${leasePeriods.tenantId} = ${user.tenantId}
        and ${leasePeriods.propertyId} = ${bookings.propertyId}
        and ${leasePeriods.bookingId} = ${bookings.id}
        and ${unsettledPeriod}
      order by ${periodDueDate}, ${leasePeriods.opening} desc limit 1
    ) end`;

    const bookingRows = await this.db
      .select({
        id: bookings.id,
        roomId: bookings.roomId,
        kind: bookings.kind,
        channel: channelRefColumns,
        checkIn: bookings.checkIn,
        checkOut: bookings.checkOut,
        hourly: bookings.hourly,
        startsAt: bookings.startsAt,
        endsAt: bookings.endsAt,
        blockedUntil: bookings.blockedUntil,
        comboName: bookings.comboName,
        guestName: bookings.guestName,
        hasConflict: sql<boolean>`${bookings.id} in (${conflicted})`,
        pendingClosures,
        leaseReminder,
      })
      .from(bookings)
      .innerJoin(rooms, and(eq(rooms.id, bookings.roomId), eq(rooms.tenantId, user.tenantId), eq(rooms.isActive, true)))
      .innerJoin(properties, and(eq(properties.id, bookings.propertyId), eq(properties.tenantId, user.tenantId), eq(properties.isActive, true)))
      .leftJoin(salesChannels, eq(salesChannels.id, bookings.channelId))
      .where(
        and(
          eq(bookings.tenantId, user.tenantId),
          occupying(),
          lte(bookings.checkIn, q.to),
          sql`${bookings.checkOut} > ${q.from}`,
          this.access.propertyCondition(bookings.propertyId, filter),
        ),
      )
      .orderBy(asc(bookings.checkIn));

    return {
      from: q.from,
      to: q.to,
      properties: roomOptions,
      bookings: bookingRows.map(({ comboName: _, ...b }) => ({
        ...b,
        channel: toChannelRef(b.channel),
        startsAt: fromDbLocal(b.startsAt),
        endsAt: fromDbLocal(b.endsAt),
        blockedUntil: fromDbLocal(b.blockedUntil),
        hourly: hourlyOf({ ...b, comboName: _ }),
      })),
    };
  }
}
