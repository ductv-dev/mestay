import {
  and,
  bookings,
  eq,
  gte,
  ne,
  properties,
  rooms,
  sql,
  tenants,
  type Database,
} from '@mestay/db';
import { addDays, CHANNELS, todayIso, type Channel } from '@mestay/shared';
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
      .select({ id: rooms.id, name: rooms.name, propertyName: properties.name })
      .from(rooms)
      .innerJoin(properties, eq(properties.id, rooms.propertyId))
      .innerJoin(tenants, eq(tenants.id, rooms.tenantId))
      .where(and(eq(rooms.icalExportToken, token), eq(tenants.isActive, true)))
      .limit(1);
    if (!room) throw new NotFoundException();

    const exclude = CHANNELS.includes(channel as Channel) ? (channel as Channel) : null;
    const rows = await this.db
      .select({ id: bookings.id, checkIn: bookings.checkIn, checkOut: bookings.checkOut })
      .from(bookings)
      .where(
        and(
          eq(bookings.roomId, room.id),
          ne(bookings.status, 'cancelled'),
          gte(bookings.checkOut, addDays(todayIso(), -7)),
          exclude
            ? sql`not (${bookings.source} = ${exclude} and ${bookings.icalFeedId} is not null)`
            : undefined,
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
