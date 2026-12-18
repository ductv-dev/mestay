import {
  and,
  bookings,
  count,
  eq,
  inArray,
  isNull,
  properties,
  rooms,
  salesChannels,
  sql,
  syncConflicts,
  type Database,
} from '@mestay/db';
import {
  diffDays,
  todayIso,
  type DateRangeQuery,
  type RevenueReport,
  type TodaySummary,
} from '@mestay/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AccessService } from '../common/access.service';
import type { TenantUser } from '../common/request-user';
import { BookingsService, occupying, toBooking } from '../bookings/bookings.service';
import { DB } from '../db/db.module';

@Injectable()
export class ReportsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly access: AccessService,
    private readonly bookingsService: BookingsService,
  ) {}

  /**
   * Doanh thu theo đêm: tiền của mỗi booking chia đều cho số đêm,
   * nên booking kéo dài qua 2 tháng được tính đúng vào từng tháng.
   */
  async revenue(user: TenantUser, q: DateRangeQuery): Promise<RevenueReport> {
    const filter = await this.access.resolvePropertyFilter(user, q.propertyId);
    const propertyCond =
      filter === null
        ? sql``
        : filter.length
          ? sql`and ${inArray(bookings.propertyId, filter)}`
          : sql`and false`;

    const nights = sql`
      with n as (
        select ${bookings.propertyId} as property_id,
               ${bookings.channelId} as channel_id,
               gs::date as night,
               ${bookings.totalAmount}::numeric / (${bookings.checkOut} - ${bookings.checkIn}) as nightly
        from ${bookings}
        cross join lateral generate_series(
          ${bookings.checkIn}::timestamp,
          (${bookings.checkOut} - 1)::timestamp,
          interval '1 day'
        ) as gs
        where ${bookings.tenantId} = ${user.tenantId}
          and ${bookings.kind} = 'reservation'
          and ${bookings.status} not in ('cancelled', 'no_show')
          and ${bookings.deletedAt} is null
          and ${bookings.checkIn} <= ${q.to}::date
          and ${bookings.checkOut} > ${q.from}::date
          ${propertyCond}
      )`;
    const inRange = sql`where night between ${q.from}::date and ${q.to}::date`;

    const [days, byChannel, byProperty] = await Promise.all([
      this.db.execute<{ date: string; revenue: number; room_nights: number }>(sql`
        ${nights}
        select to_char(night, 'YYYY-MM-DD') as date,
               round(sum(nightly))::float8 as revenue,
               count(*)::int as room_nights
        from n ${inRange}
        group by night order by night`),
      this.db.execute<{ key: string; label: string; color: string; revenue: number; room_nights: number }>(sql`
        ${nights}
        select c.id::text as key, c.name as label, c.color as color,
               round(sum(nightly))::float8 as revenue, count(*)::int as room_nights
        from n join ${salesChannels} c on c.id = n.channel_id ${inRange}
        group by c.id, c.name, c.color order by revenue desc`),
      this.db.execute<{ key: string; label: string; revenue: number; room_nights: number }>(sql`
        ${nights}
        select p.id::text as key, p.name as label,
               round(sum(nightly))::float8 as revenue, count(*)::int as room_nights
        from n join ${properties} p on p.id = n.property_id ${inRange}
        group by p.id, p.name order by revenue desc`),
    ]);

    const [roomCount] = await this.db
      .select({ value: count() })
      .from(rooms)
      .where(
        and(
          eq(rooms.tenantId, user.tenantId),
          eq(rooms.isActive, true),
          this.access.propertyCondition(rooms.propertyId, filter),
        ),
      );

    const totalRevenue = days.reduce((s, d) => s + Number(d.revenue), 0);
    const roomNightsSold = days.reduce((s, d) => s + Number(d.room_nights), 0);
    const roomNightsAvailable = (roomCount?.value ?? 0) * (diffDays(q.from, q.to) + 1);

    return {
      from: q.from,
      to: q.to,
      totalRevenue,
      roomNightsSold,
      roomNightsAvailable,
      occupancy: roomNightsAvailable ? roomNightsSold / roomNightsAvailable : 0,
      adr: roomNightsSold ? Math.round(totalRevenue / roomNightsSold) : 0,
      days: days.map((d) => ({ date: d.date, revenue: Number(d.revenue), roomNights: Number(d.room_nights) })),
      byChannel: byChannel.map((r) => ({
        key: r.key,
        label: r.label,
        color: r.color,
        revenue: Number(r.revenue),
        roomNights: Number(r.room_nights),
      })),
      byProperty: byProperty.map((r) => ({
        key: r.key,
        label: r.label,
        revenue: Number(r.revenue),
        roomNights: Number(r.room_nights),
      })),
    };
  }

  /**
   * Tổng quan hôm nay cho trang chủ: khách đến, khách đi, đang ở, cảnh báo trùng,
   * booking còn kênh chưa khóa lịch, tiền còn phải thu.
   */
  async today(user: TenantUser, propertyId?: string): Promise<TodaySummary> {
    const date = todayIso();
    const active = occupying();
    const reservation = eq(bookings.kind, 'reservation');
    const pendingClosure = sql`exists (
      select 1 from "booking_channel_closures" c
      where c."booking_id" = ${bookings.id} and c."closed_at" is null
    )`;
    const [arrivals, departures, inHouse, pendingClosures] = await Promise.all([
      this.bookingsService.query(user, [active, reservation, eq(bookings.checkIn, date)], propertyId),
      this.bookingsService.query(user, [active, reservation, eq(bookings.checkOut, date)], propertyId),
      this.bookingsService.query(
        user,
        [active, reservation, sql`${bookings.checkIn} <= ${date}`, sql`${bookings.checkOut} > ${date}`],
        propertyId,
      ),
      this.bookingsService.query(user, [active, sql`${bookings.checkOut} > ${date}`, pendingClosure], propertyId),
    ]);

    const filter = await this.access.resolvePropertyFilter(user, propertyId);
    const [roomCount] = await this.db
      .select({ value: count() })
      .from(rooms)
      .where(
        and(
          eq(rooms.tenantId, user.tenantId),
          eq(rooms.isActive, true),
          this.access.propertyCondition(rooms.propertyId, filter),
        ),
      );
    const [conflicts] = await this.db
      .select({ value: count() })
      .from(syncConflicts)
      .innerJoin(rooms, eq(rooms.id, syncConflicts.roomId))
      .where(
        and(
          eq(syncConflicts.tenantId, user.tenantId),
          isNull(syncConflicts.resolvedAt),
          this.access.propertyCondition(rooms.propertyId, filter),
        ),
      );

    return {
      date,
      arrivals: arrivals.map(toBooking),
      departures: departures.map(toBooking),
      inHouseCount: inHouse.length,
      pendingClosures: pendingClosures.map(toBooking),
      // Khách đang ở (đã gồm khách đến hôm nay) còn nợ bao nhiêu.
      outstandingAmount: inHouse.reduce((s, b) => s + Math.max(0, b.totalAmount - b.paidAmount), 0),
      activeRoomCount: roomCount?.value ?? 0,
      openConflicts: conflicts?.value ?? 0,
    };
  }
}
