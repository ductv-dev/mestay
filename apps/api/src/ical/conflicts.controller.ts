import {
  and,
  desc,
  eq,
  icalFeeds,
  isNull,
  properties,
  rooms,
  salesChannels,
  sql,
  syncConflicts,
  type Database,
} from '@mestay/db';
import type { SyncConflict } from '@mestay/shared';
import { Controller, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { channelRefColumns, toChannelRef } from '../channels/channels.service';
import { AccessService } from '../common/access.service';
import { TenantUserParam } from '../common/decorators';
import type { TenantUser } from '../common/request-user';
import { DB } from '../db/db.module';

/** Danh sách booking OTA bị trùng phòng chưa xử lý. */
@Controller('sync-conflicts')
export class ConflictsController {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly access: AccessService,
  ) {}

  @Get()
  async list(@TenantUserParam() user: TenantUser): Promise<SyncConflict[]> {
    const scope = await this.access.propertyScope(user);
    const rows = await this.db
      .select({
        id: syncConflicts.id,
        roomId: syncConflicts.roomId,
        roomName: rooms.name,
        propertyName: properties.name,
        channel: channelRefColumns,
        externalUid: syncConflicts.externalUid,
        checkIn: syncConflicts.checkIn,
        checkOut: syncConflicts.checkOut,
        summary: syncConflicts.summary,
        conflictingBookingId: syncConflicts.conflictingBookingId,
        detectedAt: syncConflicts.detectedAt,
      })
      .from(syncConflicts)
      .innerJoin(rooms, eq(rooms.id, syncConflicts.roomId))
      .innerJoin(properties, eq(properties.id, rooms.propertyId))
      .innerJoin(icalFeeds, eq(icalFeeds.id, syncConflicts.icalFeedId))
      .innerJoin(salesChannels, eq(salesChannels.id, icalFeeds.channelId))
      .where(
        and(
          eq(syncConflicts.tenantId, user.tenantId),
          isNull(rooms.deletedAt),
          isNull(syncConflicts.resolvedAt),
          this.access.propertyCondition(rooms.propertyId, scope),
        ),
      )
      .orderBy(desc(syncConflicts.detectedAt));
    return rows.map((r) => ({
      ...r,
      channel: toChannelRef(r.channel)!,
      detectedAt: r.detectedAt.toISOString(),
    }));
  }

  /** Đánh dấu đã xử lý (đã đổi phòng cho khách hoặc đây là cảnh báo nhầm). */
  @Post(':id/resolve')
  @HttpCode(204)
  async resolve(@TenantUserParam() user: TenantUser, @Param('id', ParseUUIDPipe) id: string) {
    const conflict = await this.db.query.syncConflicts.findFirst({
      where: and(eq(syncConflicts.id, id), eq(syncConflicts.tenantId, user.tenantId)),
    });
    if (!conflict) throw new NotFoundException('Không tìm thấy cảnh báo');
    await this.access.assertRoom(user, conflict.roomId, 'write');
    await this.db
      .update(syncConflicts)
      .set({ resolvedAt: sql`now()`, resolvedById: user.id })
      .where(eq(syncConflicts.id, id));
  }
}
