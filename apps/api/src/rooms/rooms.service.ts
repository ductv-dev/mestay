import {
  and,
  asc,
  eq,
  icalFeeds,
  properties,
  rooms,
  roomTypes,
  type Database,
} from '@mestay/db';
import type {
  IcalFeed,
  RoomDetail,
  icalFeedInputSchema,
  roomInputSchema,
  roomUpdateSchema,
} from '@mestay/shared';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { z } from 'zod';
import { AccessService } from '../common/access.service';
import { rethrowPgError } from '../common/pg-errors';
import type { TenantUser } from '../common/request-user';
import { ENV, type Env } from '../config/env';
import { DB } from '../db/db.module';
import { IcalSyncService } from '../ical/ical-sync.service';
import { assertPublicIcalUrl } from '../ical/url-guard';

@Injectable()
export class RoomsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly access: AccessService,
    private readonly sync: IcalSyncService,
  ) {}

  async get(user: TenantUser, id: string): Promise<RoomDetail> {
    const room = await this.access.assertRoom(user, id);
    const [extra] = await this.db
      .select({ propertyName: properties.name, roomTypeName: roomTypes.name })
      .from(rooms)
      .innerJoin(properties, eq(properties.id, rooms.propertyId))
      .leftJoin(roomTypes, eq(roomTypes.id, rooms.roomTypeId))
      .where(eq(rooms.id, id));
    const feeds = await this.db
      .select()
      .from(icalFeeds)
      .where(eq(icalFeeds.roomId, id))
      .orderBy(asc(icalFeeds.createdAt));
    return {
      id: room.id,
      propertyId: room.propertyId,
      roomTypeId: room.roomTypeId,
      roomTypeName: extra?.roomTypeName ?? null,
      name: room.name,
      isActive: room.isActive,
      sortOrder: room.sortOrder,
      propertyName: extra?.propertyName ?? '',
      exportUrl: `${this.env.PUBLIC_API_URL}/api/ical/rooms/${room.icalExportToken}.ics`,
      feeds: feeds.map(toFeed),
    };
  }

  async create(user: TenantUser, input: z.output<typeof roomInputSchema>) {
    await this.access.assertProperty(user, input.propertyId);
    if (input.roomTypeId) await this.assertRoomType(input.propertyId, input.roomTypeId);
    try {
      const [row] = await this.db
        .insert(rooms)
        .values({ ...input, roomTypeId: input.roomTypeId ?? null, tenantId: user.tenantId })
        .returning({ id: rooms.id });
      return this.get(user, row!.id);
    } catch (e) {
      rethrowPgError(e, { unique: 'Tòa này đã có phòng cùng tên' });
    }
  }

  async update(user: TenantUser, id: string, input: z.output<typeof roomUpdateSchema>) {
    const room = await this.access.assertRoom(user, id);
    if (input.roomTypeId) await this.assertRoomType(room.propertyId, input.roomTypeId);
    try {
      await this.db.update(rooms).set(input).where(eq(rooms.id, id));
    } catch (e) {
      rethrowPgError(e, { unique: 'Tòa này đã có phòng cùng tên' });
    }
    return this.get(user, id);
  }

  async addFeed(user: TenantUser, roomId: string, input: z.output<typeof icalFeedInputSchema>) {
    await this.access.assertRoom(user, roomId);
    assertPublicIcalUrl(input.url);
    try {
      const [row] = await this.db
        .insert(icalFeeds)
        .values({ tenantId: user.tenantId, roomId, channel: input.channel, url: input.url })
        .returning();
      return toFeed(row!);
    } catch (e) {
      rethrowPgError(e, { unique: 'Link iCal này đã được thêm cho phòng' });
    }
  }

  async removeFeed(user: TenantUser, feedId: string) {
    const feed = await this.db.query.icalFeeds.findFirst({
      where: and(eq(icalFeeds.id, feedId), eq(icalFeeds.tenantId, user.tenantId)),
    });
    if (!feed) throw new NotFoundException('Không tìm thấy link iCal');
    await this.access.assertRoom(user, feed.roomId);
    // Booking đã kéo về vẫn giữ lại (ical_feed_id tự chuyển thành null).
    await this.db.delete(icalFeeds).where(eq(icalFeeds.id, feedId));
  }

  async syncNow(user: TenantUser, roomId: string) {
    await this.access.assertRoom(user, roomId);
    return this.sync.syncRoom(roomId);
  }

  private async assertRoomType(propertyId: string, roomTypeId: string) {
    const type = await this.db.query.roomTypes.findFirst({
      where: and(eq(roomTypes.id, roomTypeId), eq(roomTypes.propertyId, propertyId)),
    });
    if (!type) throw new BadRequestException('Loại phòng không thuộc tòa này');
  }
}

function toFeed(f: typeof icalFeeds.$inferSelect): IcalFeed {
  return {
    id: f.id,
    roomId: f.roomId,
    channel: f.channel,
    url: f.url,
    isActive: f.isActive,
    lastSyncedAt: f.lastSyncedAt?.toISOString() ?? null,
    lastStatus: f.lastStatus,
    lastError: f.lastError,
  };
}
