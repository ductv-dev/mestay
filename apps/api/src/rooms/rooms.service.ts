import {
  and,
  asc,
  auditLogs,
  bookings,
  eq,
  gt,
  icalFeeds,
  isNull,
  properties,
  roomChannelListings,
  rooms,
  salesChannels,
  sql,
  type Database,
  type DbExecutor,
} from '@mestay/db';
import { roomSequence, todayIso, type BulkRoomsInput, type BulkRoomsResult } from '@mestay/shared';
import type {
  IcalFeed,
  RoomDeleteInput,
  RoomDeletionCheck,
  RoomDetail,
  icalFeedInputSchema,
  roomInputSchema,
  roomListingsInputSchema,
  roomUpdateSchema,
} from '@mestay/shared';
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { z } from 'zod';
import { occupying } from '../bookings/bookings.service';
import { AccessService } from '../common/access.service';
import { AuditService, diffRecords, snapshotOf } from '../common/audit.service';
import { PlanLimits } from '../common/plan-limits.service';
import { rethrowPgError } from '../common/pg-errors';
import type { TenantUser } from '../common/request-user';
import { channelRefColumns, ChannelsService, toChannelRef } from '../channels/channels.service';
import { ENV, type Env } from '../config/env';
import { DB } from '../db/db.module';
import { IcalSyncService } from '../ical/ical-sync.service';
import { assertPublicIcalUrl } from '../ical/url-guard';
import { toRoom } from '../properties/properties.service';

const DUPLICATE_NAME = 'Tòa này đã có phòng cùng tên';

@Injectable()
export class RoomsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly channels: ChannelsService,
    private readonly sync: IcalSyncService,
    private readonly limits: PlanLimits,
  ) {}

  async get(user: TenantUser, id: string): Promise<RoomDetail> {
    const room = await this.access.assertRoom(user, id);
    const [property] = await this.db
      .select({ name: properties.name, isActive: properties.isActive, features: properties.features })
      .from(properties)
      .where(and(eq(properties.id, room.propertyId), eq(properties.tenantId, user.tenantId), isNull(properties.deletedAt)));
    if (!property) throw new NotFoundException('Không tìm thấy tòa');
    const feeds = await this.db
      .select({ feed: icalFeeds, channel: channelRefColumns })
      .from(icalFeeds)
      .innerJoin(salesChannels, eq(salesChannels.id, icalFeeds.channelId))
      .where(eq(icalFeeds.roomId, id))
      .orderBy(asc(icalFeeds.createdAt));
    const listings = await this.db
      .select({ listingRef: roomChannelListings.listingRef, channel: channelRefColumns })
      .from(roomChannelListings)
      .innerJoin(salesChannels, eq(salesChannels.id, roomChannelListings.channelId))
      .where(and(eq(roomChannelListings.roomId, id), eq(roomChannelListings.isActive, true)))
      .orderBy(asc(salesChannels.sortOrder));
    const readOnly = await this.access.readOnlyProperties(user);
    return {
      ...toRoom(room),
      propertyName: property.name, propertyActive: property.isActive, propertyFeatures: property.features,
      exportUrl: `${this.env.PUBLIC_API_URL}/api/ical/rooms/${room.icalExportToken}.ics`,
      feeds: feeds.map((f) => toFeed(f.feed, f.channel)),
      listings: listings.map((l) => ({ channel: toChannelRef(l.channel)!, listingRef: l.listingRef })),
      readOnly: readOnly.has(room.propertyId),
    };
  }

  private async lockProperty(tx: DbExecutor, user: TenantUser, propertyId: string) {
    await this.access.assertPropertyAccess(user, propertyId, 'write', tx);
    const [property] = await tx.select({ id: properties.id }).from(properties).where(and(
      eq(properties.tenantId, user.tenantId), eq(properties.id, propertyId), isNull(properties.deletedAt),
    )).for('update');
    if (!property) throw new NotFoundException('Không tìm thấy tòa');
  }

  async createBulk(user: TenantUser, input: BulkRoomsInput): Promise<BulkRoomsResult> {
    const { propertyId } = input;
    const { tenantId } = user;
    const requested = roomSequence(input);
    try {
      return await this.db.transaction((tx) => this.limits.within(tx, tenantId, 'rooms', async () => {
        await this.lockProperty(tx, user, propertyId);
        const existing = await tx.select({ name: rooms.name, sortOrder: rooms.sortOrder }).from(rooms).where(and(
          eq(rooms.tenantId, tenantId), eq(rooms.propertyId, propertyId), isNull(rooms.deletedAt),
        ));
        const names = new Set(existing.map((room) => room.name));
        const pending = requested.filter((room) => !names.has(room.name));
        const last = existing.reduce((max, room) => Math.max(max, room.sortOrder), 0);
        for (let offset = 0; offset < pending.length; offset += 500) {
          const batch = pending.slice(offset, offset + 500).map((room, index) => ({
            ...room, tenantId, propertyId, sortOrder: last + offset + index + 1,
          }));
          const created = await tx.insert(rooms).values(batch).returning();
          await this.audit.logMany(tx, user, created.map((room) => ({
            action: 'create', entityType: 'room', entityId: room.id, propertyId, snapshot: snapshotOf(room),
          })));
        }
        return { created: pending.length, skipped: requested.length - pending.length };
      }));
    } catch (error) {
      rethrowPgError(error, { unique: DUPLICATE_NAME });
    }
  }

  async create(user: TenantUser, input: z.output<typeof roomInputSchema>) {
    try {
      const id = await this.db.transaction((tx) => this.limits.within(tx, user.tenantId, 'rooms', async () => {
        await this.lockProperty(tx, user, input.propertyId);
        const [row] = await tx
          .insert(rooms)
          .values({ ...input, tenantId: user.tenantId })
          .returning();
        await this.audit.log(tx, user, {
          action: 'create',
          entityType: 'room',
          entityId: row!.id,
          propertyId: row!.propertyId,
          snapshot: snapshotOf(row!),
        });
        return row!.id;
      }));
      return this.get(user, id);
    } catch (e) {
      rethrowPgError(e, { unique: DUPLICATE_NAME });
    }
  }

  async update(user: TenantUser, id: string, input: Partial<z.output<typeof roomUpdateSchema>>) {
    const before = await this.access.assertRoom(user, id, 'write');
    try {
      await this.db.transaction(async (tx) => {
        const write = async () => {
          const [after] = await tx.update(rooms).set(input)
            .where(and(eq(rooms.id, id), eq(rooms.tenantId, user.tenantId), isNull(rooms.deletedAt)))
            .returning();
          if (!after) throw new NotFoundException('Không tìm thấy phòng');
          const changes = diffRecords(before, after);
          if (changes) {
            await this.audit.log(tx, user, {
              action: 'update',
              entityType: 'room',
              entityId: id,
              propertyId: before.propertyId,
              changes,
            });
          }
        };
        await (input.isActive ? this.limits.within(tx, user.tenantId, 'rooms', write) : write());
      });
    } catch (e) {
      rethrowPgError(e, { unique: DUPLICATE_NAME });
    }
    return this.get(user, id);
  }

  async checkDeletion(user: TenantUser, id: string) {
    const room = await this.access.assertRoom(user, id, 'write');
    return this.deletionPlan(this.db, user, room);
  }

  private async deletionPlan(
    db: Database | DbExecutor,
    user: TenantUser,
    room: typeof rooms.$inferSelect,
  ): Promise<RoomDeletionCheck> {
    const inRoom = and(
      eq(bookings.tenantId, user.tenantId),
      eq(bookings.propertyId, room.propertyId),
      eq(bookings.roomId, room.id),
    );
    const blockers = await db
      .select({
        id: bookings.id, kind: bookings.kind, guestName: bookings.guestName,
        checkIn: bookings.checkIn, checkOut: bookings.checkOut,
      })
      .from(bookings)
      .where(and(inRoom, occupying(), gt(bookings.checkOut, todayIso())))
      .orderBy(asc(bookings.checkIn));
    if (blockers.length) return { mode: 'blocked', bookings: blockers };

    // Tính cả booking đã hủy và booking từng được chuyển sang phòng khác.
    const [history] = await db.select({ id: bookings.id }).from(bookings).where(inRoom).limit(1);
    if (history) return { mode: 'archive', bookings: [] };
    const scope = await this.access.propertyScope(user);
    const [moved] = await db.select({ id: auditLogs.id }).from(auditLogs).where(and(
      eq(auditLogs.tenantId, user.tenantId),
      this.access.propertyCondition(auditLogs.propertyId, scope),
      eq(auditLogs.entityType, 'booking'),
      eq(auditLogs.action, 'update'),
      sql`${auditLogs.changes}->'roomId'->>0 = ${room.id}`,
    )).limit(1);
    return { mode: moved ? 'archive' : 'permanent', bookings: [] };
  }

  async remove(user: TenantUser, id: string, mode: RoomDeleteInput['mode']) {
    const current = await this.access.assertRoom(user, id, 'write');
    await this.db.transaction(async (tx) => {
      const target = and(
        eq(rooms.id, id), eq(rooms.tenantId, user.tenantId),
        eq(rooms.propertyId, current.propertyId), isNull(rooms.deletedAt),
      );
      // Khóa trước khi kiểm tra lại để không bỏ sót booking phát sinh lúc xác nhận.
      const [room] = await tx.select().from(rooms).where(target).for('update');
      if (!room) throw new NotFoundException('Không tìm thấy phòng');
      const plan = await this.deletionPlan(tx, user, room);
      if (plan.mode === 'blocked') {
        throw new ConflictException('Phòng còn booking hoặc lịch khóa đang diễn ra hay sắp tới.');
      }
      if (mode !== plan.mode) {
        throw new ConflictException('Lịch sử phòng vừa thay đổi. Vui lòng kiểm tra và xác nhận lại.');
      }
      if (mode === 'archive') {
        await tx.update(rooms).set({ isActive: false, deletedAt: sql`now()` }).where(target);
      } else {
        await tx.delete(rooms).where(target);
      }
      await this.audit.log(tx, user, {
        entityType: 'room',
        entityId: id,
        propertyId: room.propertyId,
        action: 'delete',
        snapshot: { id: room.id, name: room.name, propertyId: room.propertyId, mode },
      });
    });
  }

  /** Đặt lại danh sách kênh phòng đang bán (dùng để nhắc khóa lịch). */
  async setListings(user: TenantUser, id: string, input: z.output<typeof roomListingsInputSchema>) {
    const room = await this.access.assertRoom(user, id, 'write');
    const channelIds = input.listings.map((l) => l.channelId);
    if (new Set(channelIds).size !== channelIds.length) {
      throw new BadRequestException('Mỗi kênh chỉ chọn một lần');
    }
    for (const channelId of channelIds) await this.channels.assertUsable(user.tenantId, channelId);

    await this.db.transaction(async (tx) => {
      const before = await tx
        .select({ channelId: roomChannelListings.channelId, listingRef: roomChannelListings.listingRef })
        .from(roomChannelListings)
        .where(and(eq(roomChannelListings.roomId, id), eq(roomChannelListings.isActive, true)));
      await tx.delete(roomChannelListings).where(eq(roomChannelListings.roomId, id));
      if (input.listings.length) {
        await tx.insert(roomChannelListings).values(
          input.listings.map((l) => ({
            tenantId: user.tenantId,
            roomId: id,
            channelId: l.channelId,
            listingRef: l.listingRef ?? null,
          })),
        );
      }
      await this.audit.log(tx, user, {
        action: 'set_listings',
        entityType: 'room',
        entityId: id,
        propertyId: room.propertyId,
        changes: { listings: [before, input.listings] },
      });
    });
    return this.get(user, id);
  }

  async addFeed(user: TenantUser, roomId: string, input: z.output<typeof icalFeedInputSchema>) {
    await this.access.assertRoom(user, roomId, 'write');
    await this.channels.assertUsable(user.tenantId, input.channelId);
    assertPublicIcalUrl(input.url);
    try {
      const [row] = await this.db
        .insert(icalFeeds)
        .values({ tenantId: user.tenantId, roomId, channelId: input.channelId, url: input.url })
        .returning({ id: icalFeeds.id });
      const [created] = await this.db
        .select({ feed: icalFeeds, channel: channelRefColumns })
        .from(icalFeeds)
        .innerJoin(salesChannels, eq(salesChannels.id, icalFeeds.channelId))
        .where(eq(icalFeeds.id, row!.id));
      return toFeed(created!.feed, created!.channel);
    } catch (e) {
      rethrowPgError(e, { unique: 'Link iCal này đã được thêm cho phòng' });
    }
  }

  async removeFeed(user: TenantUser, feedId: string) {
    const feed = await this.db.query.icalFeeds.findFirst({
      where: and(eq(icalFeeds.id, feedId), eq(icalFeeds.tenantId, user.tenantId)),
    });
    if (!feed) throw new NotFoundException('Không tìm thấy link iCal');
    await this.access.assertRoom(user, feed.roomId, 'write');
    // Booking đã kéo về vẫn giữ lại (ical_feed_id tự chuyển thành null).
    await this.db.delete(icalFeeds).where(eq(icalFeeds.id, feedId));
  }

  async syncNow(user: TenantUser, roomId: string) {
    await this.access.assertRoom(user, roomId, 'write');
    return this.sync.syncRoom(roomId);
  }
}

function toFeed(
  f: typeof icalFeeds.$inferSelect,
  channel: Parameters<typeof toChannelRef>[0],
): IcalFeed {
  return {
    id: f.id,
    roomId: f.roomId,
    channel: toChannelRef(channel)!,
    url: f.url,
    isActive: f.isActive,
    lastSyncedAt: f.lastSyncedAt?.toISOString() ?? null,
    lastStatus: f.lastStatus,
    lastError: f.lastError,
  };
}
