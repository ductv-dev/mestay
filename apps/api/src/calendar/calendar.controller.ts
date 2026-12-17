import {
  and,
  asc,
  bookings,
  eq,
  isNotNull,
  isNull,
  lte,
  ne,
  properties,
  rooms,
  roomTypes,
  sql,
  syncConflicts,
  type Database,
} from '@mestay/db';
import { dateRangeQuerySchema, type CalendarProperty, type CalendarResponse, type DateRangeQuery } from '@mestay/shared';
import { Controller, Get, Inject, Query } from '@nestjs/common';
import { AccessService } from '../common/access.service';
import { TenantUserParam } from '../common/decorators';
import type { TenantUser } from '../common/request-user';
import { ZodPipe } from '../common/zod.pipe';
import { DB } from '../db/db.module';

/** Dữ liệu cho màn hình lịch tổng (phòng × ngày). */
@Controller('calendar')
export class CalendarController {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly access: AccessService,
  ) {}

  @Get()
  async get(
    @TenantUserParam() user: TenantUser,
    @Query(new ZodPipe(dateRangeQuerySchema)) q: DateRangeQuery,
  ): Promise<CalendarResponse> {
    const filter = await this.access.resolvePropertyFilter(user, q.propertyId);

    const roomRows = await this.db
      .select({
        propertyId: properties.id,
        propertyName: properties.name,
        roomId: rooms.id,
        roomName: rooms.name,
        roomTypeName: roomTypes.name,
      })
      .from(rooms)
      .innerJoin(properties, eq(properties.id, rooms.propertyId))
      .leftJoin(roomTypes, eq(roomTypes.id, rooms.roomTypeId))
      .where(
        and(
          eq(rooms.tenantId, user.tenantId),
          eq(rooms.isActive, true),
          eq(properties.isActive, true),
          this.access.propertyCondition(properties.id, filter),
        ),
      )
      .orderBy(asc(properties.name), asc(rooms.sortOrder), asc(rooms.name));

    const propertyMap = new Map<string, CalendarProperty>();
    for (const r of roomRows) {
      let p = propertyMap.get(r.propertyId);
      if (!p) {
        p = { id: r.propertyId, name: r.propertyName, rooms: [] };
        propertyMap.set(r.propertyId, p);
      }
      p.rooms.push({ id: r.roomId, name: r.roomName, roomTypeName: r.roomTypeName });
    }

    const conflicted = this.db
      .select({ id: syncConflicts.conflictingBookingId })
      .from(syncConflicts)
      .where(and(isNull(syncConflicts.resolvedAt), isNotNull(syncConflicts.conflictingBookingId)));

    const bookingRows = await this.db
      .select({
        id: bookings.id,
        roomId: bookings.roomId,
        kind: bookings.kind,
        source: bookings.source,
        status: bookings.status,
        checkIn: bookings.checkIn,
        checkOut: bookings.checkOut,
        guestName: bookings.guestName,
        hasConflict: sql<boolean>`${bookings.id} in (${conflicted})`,
      })
      .from(bookings)
      .where(
        and(
          eq(bookings.tenantId, user.tenantId),
          ne(bookings.status, 'cancelled'),
          lte(bookings.checkIn, q.to),
          sql`${bookings.checkOut} > ${q.from}`,
          this.access.propertyCondition(bookings.propertyId, filter),
        ),
      )
      .orderBy(asc(bookings.checkIn));

    return {
      from: q.from,
      to: q.to,
      properties: [...propertyMap.values()],
      bookings: bookingRows,
    };
  }
}
