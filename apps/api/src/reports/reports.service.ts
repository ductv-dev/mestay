import {
  and,
  bookings,
  count,
  eq,
  inArray,
  isNull,
  ne,
  properties,
  rooms,
  sql,
  syncConflicts,
  type Database,
} from '@mestay/db';
import {
  diffDays,
  SOURCE_LABELS,
  todayIso,
  type BookingSource,
  type DateRangeQuery,
  type RevenueReport,
  type TodaySummary,
} from '@mestay/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AccessService } from '../common/access.service';
import type { TenantUser } from '../common/request-user';
import { BookingsService, toBooking } from '../bookings/bookings.service';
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
               ${bookings.source} as source,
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
          and ${bookings.status} <> 'cancelled'
          and ${bookings.checkIn} <= ${q.to}::date
          and ${bookings.checkOut} > ${q.from}::date
          ${propertyCond}
      )`;
    const inRange = sql`where night between ${q.from}::date and ${q.to}::date`;

    const [days, bySource, byProperty] = await Promise.all([
      this.db.execute<{ date: string; revenue: number; room_nights: number }>(sql`
        ${nights}
        select to_char(night, 'YYYY-MM-DD') as date,
               round(sum(nightly))::float8 as revenue,
               count(*)::int as room_nights
        from n ${inRange}
        group by night order by night`),
      this.db.execute<{ key: BookingSource; revenue: number; room_nights: number }>(sql`
        ${nights}
        select source::text as key, round(sum(nightly))::float8 as revenue, count(*)::int as room_nights
        from n ${inRange}
        group by source order by revenue desc`),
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
      bySource: bySource.map((r) => ({
        key: r.key,
        label: SOURCE_LABELS[r.key] ?? r.key,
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

  /** Tổng quan hôm nay cho trang chủ: khách đến, khách đi, đang ở, cảnh báo trùng. */
  async today(user: TenantUser, propertyId?: string): Promise<TodaySummary> {
    const date = todayIso();
    const active = ne(bookings.status, 'cancelled');
    const reservation = eq(bookings.kind, 'reservation');
    const [arrivals, departures, inHouse] = await Promise.all([
      this.bookingsService.query(user, [active, reservation, eq(bookings.checkIn, date)], propertyId),
      this.bookingsService.query(user, [active, reservation, eq(bookings.checkOut, date)], propertyId),
      this.bookingsService.query(
        user,
        [active, reservation, sql`${bookings.checkIn} <= ${date}`, sql`${bookings.checkOut} > ${date}`],
        propertyId,
      ),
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
      activeRoomCount: roomCount?.value ?? 0,
      openConflicts: conflicts?.value ?? 0,
    };
  }
}
