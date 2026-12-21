import {
  and,
  bookings,
  count,
  eq,
  gt,
  inArray,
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
  addDays, diffDays, availableCredit, installmentTotal, PAYMENT_NOTICE_DAYS, STAY_NOTICE_DAYS, stayReminders,
  type StayReminder,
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
               case when ${bookings.kind} = 'monthly' then
                 case when income.paid_at is null then 0
                      else greatest(0, income.rent - income.discount)
                        / (${leasePeriods.end} - ${leasePeriods.start}) end
               else ${bookings.totalAmount}::numeric / (${bookings.checkOut} - ${bookings.checkIn}) end as nightly
        from ${bookings}
        left join ${leasePeriods} on ${leasePeriods.bookingId} = ${bookings.id}
          and ${leasePeriods.tenantId} = ${bookings.tenantId}
          and ${leasePeriods.propertyId} = ${bookings.propertyId}
          and not ${leasePeriods.opening}
          and ${leasePeriods.start} <= ${q.to}::date and ${leasePeriods.end} > ${q.from}::date
        left join ${leasePeriods} income on income.booking_id = ${bookings.id}
          and income.tenant_id = ${bookings.tenantId} and income.property_id = ${bookings.propertyId}
          and income.rent_start = ${leasePeriods.start}
        cross join lateral generate_series(
          greatest(coalesce(${leasePeriods.start}, ${bookings.checkIn}), ${q.from}::date)::timestamp,
          (least(coalesce(${leasePeriods.end}, ${bookings.checkOut}) - 1, ${q.to}::date))::timestamp,
          interval '1 day'
        ) as gs
        where ${bookings.tenantId} = ${user.tenantId}
          and ${bookings.kind} in ('reservation', 'monthly')
          and ${occupying()}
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
        select coalesce(c.id::text, 'monthly') as key, coalesce(c.name, 'Thuê tháng') as label,
               coalesce(c.color, '#0D9488') as color,
               round(sum(nightly))::float8 as revenue, count(*)::int as room_nights
        from n left join ${salesChannels} c on c.id = n.channel_id ${inRange}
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
      .innerJoin(properties, and(eq(properties.id, rooms.propertyId), eq(properties.tenantId, user.tenantId), eq(properties.isActive, true)))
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
    const reservation = inArray(bookings.kind, ['reservation', 'monthly']);
    const pendingClosure = sql`exists (
      select 1 from "booking_channel_closures" c
      where c."booking_id" = ${bookings.id} and c."closed_at" is null
    )`;
    const [arrivals, departures, pendingClosures] = await Promise.all([
      this.bookingsService.query(user, [active, reservation, eq(bookings.checkIn, date)], propertyId),
      this.bookingsService.query(user, [active, reservation, eq(bookings.checkOut, date)], propertyId),
      this.bookingsService.query(user, [active, sql`${bookings.checkOut} > ${date}`, pendingClosure], propertyId),
    ]);

    const { scope: filter, readOnly } = await this.access.propertyAccess(user, propertyId);
    const [roomCount] = await this.db
      .select({ value: count() })
      .from(rooms)
      .innerJoin(properties, and(eq(properties.id, rooms.propertyId), eq(properties.tenantId, user.tenantId), eq(properties.isActive, true)))
      .where(
        and(
          eq(rooms.tenantId, user.tenantId),
          eq(rooms.isActive, true),
          this.access.propertyCondition(rooms.propertyId, filter),
        ),
      );
    const location = { propertyName: properties.name, roomName: rooms.name, guestName: bookings.guestName };
    const roomJoin = and(eq(rooms.id, bookings.roomId), eq(rooms.tenantId, user.tenantId));
    const propertyJoin = and(eq(properties.id, bookings.propertyId), eq(properties.tenantId, user.tenantId));
    const stays = await this.db.select({
      ...location, id: bookings.id, propertyId: bookings.propertyId, kind: bookings.kind,
      propertyActive: properties.isActive, roomActive: rooms.isActive,
      checkIn: bookings.checkIn, checkOut: bookings.checkOut, residents: bookings.residents,
    }).from(bookings).innerJoin(rooms, roomJoin).innerJoin(properties, propertyJoin)
      .where(and(
        eq(bookings.tenantId, user.tenantId), this.access.propertyCondition(bookings.propertyId, filter),
        active, reservation, gt(bookings.checkOut, date), lte(bookings.checkIn, addDays(date, STAY_NOTICE_DAYS)),
      ));
    const reminders = stays.flatMap((stay) =>
      stayReminders(date, stay, readOnly.has(stay.propertyId) ? [] : stay.residents));
    const dueDate = sql`case when ${leasePeriods.opening} then ${leasePeriods.start} else ${leasePeriods.end} - 1 end`;
    const due = await this.db
      .select({ ...location, bookingId: bookings.id, date: sql<string>`(${dueDate})::text`,
        total: leasePeriods.total, installments: leasePeriods.installments,
        credit: leasePeriods.credit, depositUsed: leasePeriods.depositUsed })
      .from(leasePeriods)
      .innerJoin(bookings, and(
        eq(bookings.id, leasePeriods.bookingId), eq(bookings.tenantId, user.tenantId),
        eq(bookings.propertyId, leasePeriods.propertyId), occupying(),
      ))
      .innerJoin(rooms, roomJoin).innerJoin(properties, propertyJoin)
      .where(and(
        eq(leasePeriods.tenantId, user.tenantId), this.access.propertyCondition(leasePeriods.propertyId, filter),
        isNull(leasePeriods.paidAt), sql`${dueDate} <= ${addDays(date, PAYMENT_NOTICE_DAYS)}`,
      ));
    const payments = due.map(({ guestName, total, installments, credit, depositUsed, ...room }): StayReminder => ({
      amountDue: total === null ? null : total - availableCredit({ credit, depositUsed }) - installmentTotal({ installments }),
      ...room, kind: 'payment', name: guestName ?? '',
    }));
    const [conflicts] = await this.db
      .select({ value: count() })
      .from(syncConflicts)
      .innerJoin(rooms, eq(rooms.id, syncConflicts.roomId))
      .where(
        and(
          eq(syncConflicts.tenantId, user.tenantId),
          isNull(rooms.deletedAt),
          isNull(syncConflicts.resolvedAt),
          this.access.propertyCondition(rooms.propertyId, filter),
        ),
      );

    return {
      date,
      leasesDue: new Set(payments.filter((item) => item.date <= date).map((item) => item.bookingId)).size,
      reminders: reminders.concat(payments).sort((a, b) => a.date.localeCompare(b.date) || a.roomName.localeCompare(b.roomName)),
      arrivals: arrivals.map(toBooking),
      departures: departures.map(toBooking),
      inHouseCount: stays.filter((stay) => stay.propertyActive && stay.roomActive && stay.checkIn <= date).length,
      pendingClosures: pendingClosures.map(toBooking),
      activeRoomCount: roomCount?.value ?? 0,
      openConflicts: conflicts?.value ?? 0,
    };
  }
}
