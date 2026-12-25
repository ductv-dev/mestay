import {
  and,
  asc,
  bookings,
  count,
  eq,
  gt,
  inArray,
  isNull,
  leasePeriods,
  lt,
  lte,
  or,
  properties,
  rooms,
  salesChannels,
  sql,
  syncConflicts,
  type Database,
} from '@mestay/db';
import {
  addDays, diffDays, nowLocal, availableCredit, installmentTotal, PAYMENT_NOTICE_DAYS, STAY_NOTICE_DAYS, stayReminders,
  type StayReminder,
  todayIso,
  type DateRangeQuery,
  type PropertyRevenue,
  type PropertyToday,
  type RevenueBreakdown,
  type RevenueReport,
  type TodaySummary,
} from '@mestay/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AccessService } from '../common/access.service';
import type { TenantUser } from '../common/request-user';
import { BookingsService, occupying, toBooking } from '../bookings/bookings.service';
import { DB } from '../db/db.module';
import { toDbLocal } from '../common/local-time';
import { periodDueDate as dueDate } from '../leases/lease-period.sql';

/** Tòa đang hoạt động trong phạm vi, kèm số phòng đang dùng. */
export interface PropertyRooms {
  id: string;
  name: string;
  rooms: number;
}

/**
 * Doanh thu theo tòa kèm công suất và giá trung bình của từng tòa.
 * Tòa đang hoạt động chưa có doanh thu vẫn có một dòng (doanh thu 0) để thấy tòa đang trống.
 * Lượt thuê giờ không tính đêm phòng nên giá trung bình mỗi đêm bỏ phần doanh thu thuê giờ.
 */
export function propertyRevenue(rows: RevenueBreakdown[], propertyRooms: PropertyRooms[], days: number): PropertyRevenue[] {
  const roomsById = new Map(propertyRooms.map((p) => [p.id, p.rooms]));
  const withRevenue = new Set(rows.map((r) => r.key));
  const empty = propertyRooms
    .filter((p) => !withRevenue.has(p.id))
    .map((p): RevenueBreakdown => ({ key: p.id, label: p.name, revenue: 0, roomNights: 0 }));
  return rows.concat(empty).map((r) => {
    const roomNightsAvailable = (roomsById.get(r.key) ?? 0) * days;
    return {
      ...r,
      roomNightsAvailable,
      occupancy: roomNightsAvailable ? r.roomNights / roomNightsAvailable : 0,
      adr: r.roomNights ? Math.round((r.revenue - (r.hourlyRevenue ?? 0)) / r.roomNights) : 0,
    };
  });
}

/** Số liệu hôm nay của từng tòa đang hoạt động. */
export function propertyToday(
  propertyRooms: PropertyRooms[],
  data: {
    date: string;
    arrivals: { propertyId: string }[];
    departures: { propertyId: string }[];
    stays: { propertyId: string; propertyActive: boolean; roomActive: boolean; checkIn: string }[];
    due: { propertyId: string; bookingId: string; date: string }[];
  },
): PropertyToday[] {
  const tally = (items: { propertyId: string }[]) => {
    const counts = new Map<string, number>();
    for (const item of items) counts.set(item.propertyId, (counts.get(item.propertyId) ?? 0) + 1);
    return counts;
  };
  const arrivals = tally(data.arrivals);
  const departures = tally(data.departures);
  const inHouse = tally(data.stays.filter((s) => s.propertyActive && s.roomActive && s.checkIn <= data.date));
  // Một hợp đồng có thể nợ nhiều kỳ: đếm theo hợp đồng.
  const leasesDue = new Map<string, Set<string>>();
  for (const item of data.due) {
    if (item.date > data.date) continue;
    const ids = leasesDue.get(item.propertyId) ?? new Set<string>();
    leasesDue.set(item.propertyId, ids.add(item.bookingId));
  }
  return propertyRooms.map((p) => ({
    propertyId: p.id,
    propertyName: p.name,
    activeRoomCount: p.rooms,
    inHouseCount: inHouse.get(p.id) ?? 0,
    arrivals: arrivals.get(p.id) ?? 0,
    departures: departures.get(p.id) ?? 0,
    leasesDue: leasesDue.get(p.id)?.size ?? 0,
  }));
}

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
   * Lượt thuê giờ (ngày đi = hôm sau) tính cả tiền vào ngày nhận, không tính đêm phòng.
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
               ${bookings.hourly} as hourly,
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
      this.db.execute<{ date: string; revenue: number; room_nights: number; hourly_revenue: number; hourly_count: number }>(sql`
        ${nights}
        select to_char(night, 'YYYY-MM-DD') as date,
               round(sum(nightly))::float8 as revenue,
               count(*) filter (where not hourly)::int as room_nights,
               coalesce(round(sum(nightly) filter (where hourly)), 0)::float8 as hourly_revenue,
               count(*) filter (where hourly)::int as hourly_count
        from n ${inRange}
        group by night order by night`),
      this.db.execute<{ key: string; label: string; color: string; revenue: number; room_nights: number; hourly_revenue: number }>(sql`
        ${nights}
        select coalesce(c.id::text, 'monthly') as key, coalesce(c.name, 'Thuê tháng') as label,
               coalesce(c.color, '#0D9488') as color,
               round(sum(nightly))::float8 as revenue, count(*) filter (where not hourly)::int as room_nights,
               coalesce(round(sum(nightly) filter (where hourly)), 0)::float8 as hourly_revenue
        from n left join ${salesChannels} c on c.id = n.channel_id ${inRange}
        group by c.id, c.name, c.color order by revenue desc`),
      this.db.execute<{ key: string; label: string; revenue: number; room_nights: number; hourly_revenue: number }>(sql`
        ${nights}
        select p.id::text as key, p.name as label,
               round(sum(nightly))::float8 as revenue, count(*) filter (where not hourly)::int as room_nights,
               coalesce(round(sum(nightly) filter (where hourly)), 0)::float8 as hourly_revenue
        from n join ${properties} p on p.id = n.property_id ${inRange}
        group by p.id, p.name order by revenue desc`),
    ]);

    const propertyRooms = await this.propertyRooms(user, filter);
    const dayCount = diffDays(q.from, q.to) + 1;

    const totalRevenue = days.reduce((s, d) => s + Number(d.revenue), 0);
    const roomNightsSold = days.reduce((s, d) => s + Number(d.room_nights), 0);
    const hourlyRevenue = days.reduce((s, d) => s + Number(d.hourly_revenue), 0);
    const hourlyCount = days.reduce((s, d) => s + Number(d.hourly_count), 0);
    const roomNightsAvailable = propertyRooms.reduce((s, p) => s + p.rooms, 0) * dayCount;

    return {
      from: q.from,
      to: q.to,
      totalRevenue,
      roomNightsSold,
      roomNightsAvailable,
      occupancy: roomNightsAvailable ? roomNightsSold / roomNightsAvailable : 0,
      adr: roomNightsSold ? Math.round((totalRevenue - hourlyRevenue) / roomNightsSold) : 0,
      hourlyRevenue,
      hourlyCount,
      days: days.map((d) => ({ date: d.date, revenue: Number(d.revenue), roomNights: Number(d.room_nights) })),
      byChannel: byChannel.map((r) => ({
        key: r.key,
        label: r.label,
        color: r.color,
        revenue: Number(r.revenue),
        roomNights: Number(r.room_nights),
        hourlyRevenue: Number(r.hourly_revenue),
      })),
      byProperty: propertyRevenue(
        byProperty.map((r) => ({
          key: r.key, label: r.label, revenue: Number(r.revenue), roomNights: Number(r.room_nights),
          hourlyRevenue: Number(r.hourly_revenue),
        })),
        propertyRooms,
        dayCount,
      ),
    };
  }

  /** Tòa đang hoạt động trong phạm vi lọc, theo thứ tự hiển thị, kèm số phòng đang dùng. */
  private propertyRooms(user: TenantUser, filter: string[] | null): Promise<PropertyRooms[]> {
    return this.db
      .select({ id: properties.id, name: properties.name, rooms: count(rooms.id) })
      .from(properties)
      .leftJoin(rooms, and(eq(rooms.propertyId, properties.id), eq(rooms.tenantId, user.tenantId), eq(rooms.isActive, true)))
      .where(and(
        eq(properties.tenantId, user.tenantId),
        eq(properties.isActive, true),
        this.access.propertyCondition(properties.id, filter),
      ))
      .groupBy(properties.id)
      .orderBy(asc(properties.sortOrder), asc(properties.name));
  }

  /**
   * Tổng quan hôm nay cho trang chủ: khách đến, khách đi, đang ở, cảnh báo trùng,
   * booking còn kênh chưa khóa lịch, tiền còn phải thu.
   */
  async today(user: TenantUser, propertyId?: string): Promise<TodaySummary> {
    const date = todayIso();
    const now = toDbLocal(nowLocal());
    const active = occupying();
    const reservation = inArray(bookings.kind, ['reservation', 'monthly']);
    const pendingClosure = sql`exists (
      select 1 from "booking_channel_closures" c
      where c."booking_id" = ${bookings.id} and c."closed_at" is null
    )`;
    const [arrivals, departures, pendingClosures] = await Promise.all([
      this.bookingsService.query(user, [active, reservation, eq(bookings.checkIn, date)], propertyId),
      // Lượt thuê giờ có ngày đi = hôm sau: chỉ tính là khách đi khi trả phòng hôm nay sau khi nhận từ hôm trước.
      this.bookingsService.query(user, [active, reservation, or(
        and(eq(bookings.hourly, false), eq(bookings.checkOut, date)),
        and(eq(bookings.hourly, true), sql`${bookings.endsAt}::date = ${date}::date`, lt(bookings.checkIn, date)),
      )], propertyId),
      this.bookingsService.query(user, [active, sql`${bookings.checkOut} > ${date}`, pendingClosure], propertyId),
    ]);

    const { scope: filter, readOnly } = await this.access.propertyAccess(user, propertyId);
    const propertyRooms = await this.propertyRooms(user, filter);
    const location = { propertyName: properties.name, roomName: rooms.name, guestName: bookings.guestName };
    const roomJoin = and(eq(rooms.id, bookings.roomId), eq(rooms.tenantId, user.tenantId));
    const propertyJoin = and(eq(properties.id, bookings.propertyId), eq(properties.tenantId, user.tenantId));
    const stays = await this.db.select({
      ...location, id: bookings.id, propertyId: bookings.propertyId, kind: bookings.kind,
      propertyActive: properties.isActive, roomActive: rooms.isActive,
      checkIn: bookings.checkIn, checkOut: bookings.checkOut, residents: bookings.residents,
      hourly: bookings.hourly, startsAt: bookings.startsAt, endsAt: bookings.endsAt,
    }).from(bookings).innerJoin(rooms, roomJoin).innerJoin(properties, propertyJoin)
      .where(and(
        eq(bookings.tenantId, user.tenantId), this.access.propertyCondition(bookings.propertyId, filter),
        active, reservation, lte(bookings.checkIn, addDays(date, STAY_NOTICE_DAYS)),
        or(gt(bookings.checkOut, date), and(eq(bookings.hourly, true), sql`${bookings.endsAt} > ${now}`)),
      ));
    // Lượt thuê giờ chỉ tính đang ở trong khung giờ của lượt.
    const present = stays.filter((stay) => !stay.hourly || (stay.startsAt <= now && now < stay.endsAt));
    const reminders = stays.flatMap((stay) =>
      stayReminders(date, stay, readOnly.has(stay.propertyId) ? [] : stay.residents));
    const due = await this.db
      .select({ ...location, bookingId: bookings.id, propertyId: leasePeriods.propertyId, date: sql<string>`(${dueDate})::text`,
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
    const payments = due.map(({ guestName, total, installments, credit, depositUsed, propertyId: _, ...room }): StayReminder => ({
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
      inHouseCount: present.filter((stay) => stay.propertyActive && stay.roomActive && stay.checkIn <= date).length,
      pendingClosures: pendingClosures.map(toBooking),
      activeRoomCount: propertyRooms.reduce((s, p) => s + p.rooms, 0),
      openConflicts: conflicts?.value ?? 0,
      byProperty: propertyToday(propertyRooms, { date, arrivals, departures, stays: present, due }),
    };
  }
}
