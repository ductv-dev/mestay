import {
  and,
  bookings,
  eq,
  gte,
  isNull,
  properties,
  rooms,
  sql,
  tenants,
  type Database,
} from '@mestay/db';
import { addDays, todayIso } from '@mestay/shared';
import { Controller, Get, Header, Inject, NotFoundException, Param, Query } from '@nestjs/common';
import { Public } from '../common/decorators';
import { DB } from '../db/db.module';
import { buildIcs } from './ical.generator';

/**
 * Link iCal công khai cho từng phòng, dán vào Airbnb/Booking/Agoda để kênh đó kéo lịch về.
 * Thêm ?channel=airbnb để không trả lại chính các booking đến từ Airbnb.
 */
@Controller('ical')
export class IcalExportController {
  constructor(@Inject(DB) private readonly db: Database) {}

  @Public()
  @Get('rooms/:file')
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  @Header('Cache-Control', 'no-cache, max-age=0')
  async roomCalendar(@Param('file') file: string, @Query('channel') channel?: string) {
    const token = file.replace(/\.ics$/i, '');
    if (!/^[a-f0-9]{32,64}$/.test(token)) throw new NotFoundException();

    const [room] = await this.db
      .select({ id: rooms.id, tenantId: rooms.tenantId, name: rooms.name, propertyName: properties.name })
      .from(rooms)
      .innerJoin(properties, eq(properties.id, rooms.propertyId))
      .innerJoin(tenants, eq(tenants.id, rooms.tenantId))
      .where(and(eq(rooms.icalExportToken, token), isNull(rooms.deletedAt), eq(tenants.isActive, true)))
      .limit(1);
    if (!room) throw new NotFoundException();

    // Mã kênh cần loại trừ (vd: airbnb), không phân biệt hoa thường.
    const exclude = channel && /^[a-z0-9_-]{1,30}$/i.test(channel) ? channel.toLowerCase() : null;
    const excludeChannel = exclude
      ? // Viết tên bảng tường minh: drizzle bỏ tiền tố bảng khi select một bảng.
        sql`not ("bookings"."ical_feed_id" is not null and exists (
          select 1 from "sales_channels" sc
          where sc."id" = "bookings"."channel_id" and sc."code" = ${exclude}
        ))`
      : undefined;
    const rows = await this.db
      .select({ id: bookings.id, checkIn: bookings.checkIn, checkOut: bookings.checkOut })
      .from(bookings)
      .where(
        and(
          eq(bookings.tenantId, room.tenantId),
          eq(bookings.roomId, room.id),
          isNull(bookings.deletedAt),
          gte(bookings.checkOut, addDays(todayIso(), -7)),
          excludeChannel,
        ),
      );

    return buildIcs({
      name: `${room.propertyName} - ${room.name}`,
      // Không đưa thông tin khách ra ngoài.
      events: rows.map((b) => ({
        uid: `${b.id}@mestay`,
        start: b.checkIn,
        end: b.checkOut,
        summary: 'MeStay - Not available',
      })),
    });
  }
}
