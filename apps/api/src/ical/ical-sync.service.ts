import {
  and,
  bookings,
  eq,
  icalFeeds,
  isNull,
  lt,
  notInArray,
  PG_EXCLUSION_VIOLATION,
  pgErrorCode,
  properties,
  rooms,
  salesChannels,
  sql,
  syncConflicts,
  tenants,
  gte,
  type Database,
  type SqlClient,
} from '@mestay/db';
import { addDays, todayIso } from '@mestay/shared';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ENV, type Env } from '../config/env';
import { DB, SQL_CLIENT } from '../db/db.module';
import { AuditService, systemActor } from '../common/audit.service';
import { ImageCleanup } from '../images/image-cleanup.service';
import { retireBookingImages, withoutDocuments } from '../images/links';
import { NotificationService } from '../notifications/notification.service';
import { classifyEvent } from './classify';
import { parseIcs, type IcsEvent } from './ical.parser';

/** Khóa advisory để chỉ một instance API chạy đồng bộ tại một thời điểm. */
const SYNC_LOCK_KEY = 7_202_612; // số bất kỳ, cố định
const FETCH_TIMEOUT_MS = 20_000;
const MAX_ICS_BYTES = 5 * 1024 * 1024;
const CONCURRENCY = 5;

interface FeedRow {
  id: string;
  tenantId: string;
  roomId: string;
  propertyId: string;
  channelId: string;
  channelCode: string;
  channelName: string;
  url: string;
  roomName: string;
  propertyName: string;
}

export interface FeedSyncResult {
  feedId: string;
  ok: boolean;
  error?: string;
  events: number;
  created: number;
  updated: number;
  cancelled: number;
  conflicts: number;
}

@Injectable()
export class IcalSyncService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(IcalSyncService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(SQL_CLIENT) private readonly client: SqlClient,
    @Inject(ENV) private readonly env: Env,
    private readonly notifier: NotificationService,
    private readonly audit: AuditService,
    private readonly cleanup: ImageCleanup,
  ) {}

  onApplicationBootstrap() {
    if (!this.env.ICAL_SYNC_ENABLED) {
      this.logger.log('Đồng bộ iCal đang tắt (ICAL_SYNC_ENABLED=false)');
      return;
    }
    const everyMs = this.env.ICAL_SYNC_INTERVAL_MINUTES * 60_000;
    this.timer = setInterval(() => void this.runScheduled(), everyMs);
    // Chạy lần đầu sau khi app khởi động 15 giây.
    setTimeout(() => void this.runScheduled(), 15_000).unref();
    this.logger.log(`Đồng bộ iCal mỗi ${this.env.ICAL_SYNC_INTERVAL_MINUTES} phút`);
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Đồng bộ mọi feed, có khóa để không chạy chồng (kể cả khi chạy nhiều instance). */
  async runScheduled(): Promise<void> {
    if (this.running) return;
    this.running = true;
    let reserved: Awaited<ReturnType<SqlClient['reserve']>> | undefined;
    try {
      reserved = await this.client.reserve();
      const [lock] = await reserved<{ locked: boolean }[]>`select pg_try_advisory_lock(${SYNC_LOCK_KEY}) as locked`;
      if (!lock?.locked) return;
      try {
        await this.syncAll();
      } finally {
        await reserved`select pg_advisory_unlock(${SYNC_LOCK_KEY})`;
      }
    } catch (e) {
      this.logger.error(`Lỗi đồng bộ iCal: ${(e as Error).message}`, (e as Error).stack);
    } finally {
      reserved?.release();
      this.running = false;
    }
  }

  async syncAll(): Promise<FeedSyncResult[]> {
    const feeds = await this.feedQuery().where(
      and(eq(icalFeeds.isActive, true), eq(rooms.isActive, true), eq(properties.isActive, true), eq(tenants.isActive, true)),
    );
    const started = Date.now();
    const results = await mapLimit(feeds, CONCURRENCY, (f) => this.syncFeedRow(f));
    const failed = results.filter((r) => !r.ok).length;
    const conflicts = results.reduce((n, r) => n + r.conflicts, 0);
    this.logger.log(
      `Đồng bộ ${feeds.length} feed trong ${Date.now() - started}ms: ${failed} lỗi, ${conflicts} sự kiện trùng lịch`,
    );
    return results;
  }

  /** Đồng bộ các feed của một phòng (nút "Đồng bộ ngay" trên giao diện). */
  async syncRoom(roomId: string): Promise<FeedSyncResult[]> {
    const feeds = await this.feedQuery().where(
      and(eq(icalFeeds.roomId, roomId), eq(icalFeeds.isActive, true), eq(properties.isActive, true), eq(rooms.isActive, true), isNull(rooms.deletedAt)),
    );
    return Promise.all(feeds.map((f) => this.syncFeedRow(f)));
  }

  private feedQuery() {
    return this.db
      .select({
        id: icalFeeds.id,
        tenantId: icalFeeds.tenantId,
        roomId: icalFeeds.roomId,
        propertyId: rooms.propertyId,
        channelId: icalFeeds.channelId,
        channelCode: salesChannels.code,
        channelName: salesChannels.name,
        url: icalFeeds.url,
        roomName: rooms.name,
        propertyName: properties.name,
      })
      .from(icalFeeds)
      .innerJoin(rooms, eq(rooms.id, icalFeeds.roomId))
      .innerJoin(properties, eq(properties.id, rooms.propertyId))
      .innerJoin(tenants, eq(tenants.id, icalFeeds.tenantId))
      .innerJoin(salesChannels, eq(salesChannels.id, icalFeeds.channelId))
      .$dynamic();
  }

  private async syncFeedRow(feed: FeedRow): Promise<FeedSyncResult> {
    const result: FeedSyncResult = {
      feedId: feed.id,
      ok: false,
      events: 0,
      created: 0,
      updated: 0,
      cancelled: 0,
      conflicts: 0,
    };
    try {
      const text = await fetchIcs(feed.url);
      const today = todayIso();
      // Chỉ quan tâm lưu trú chưa kết thúc.
      const events = parseIcs(text).filter((e) => e.end > today);
      result.events = events.length;

      for (const event of events) {
        await this.upsertEvent(feed, event, result);
      }
      result.cancelled = await this.cancelRemoved(feed, events, today);
      await this.db
        .update(icalFeeds)
        .set({ lastSyncedAt: sql`now()`, lastStatus: 'ok', lastError: null })
        .where(eq(icalFeeds.id, feed.id));
      result.ok = true;
    } catch (e) {
      result.error = (e as Error).message;
      this.logger.warn(`Feed ${feed.id} (${feed.propertyName} / ${feed.roomName}): ${result.error}`);
      await this.db
        .update(icalFeeds)
        .set({ lastSyncedAt: sql`now()`, lastStatus: 'error', lastError: result.error.slice(0, 500) })
        .where(eq(icalFeeds.id, feed.id));
    }
    return result;
  }

  private async upsertEvent(feed: FeedRow, event: IcsEvent, result: FeedSyncResult) {
    const kind = classifyEvent(feed.channelCode, event.summary);
    const existing = await this.db.query.bookings.findFirst({
      where: and(eq(bookings.tenantId, feed.tenantId), eq(bookings.propertyId, feed.propertyId),
        eq(bookings.icalFeedId, feed.id), eq(bookings.externalUid, event.uid)),
    });

    try {
      if (existing) {
        const changed =
          existing.checkIn !== event.start ||
          existing.checkOut !== event.end ||
          // Booking do đồng bộ tự xóa trước đó (sự kiện biến mất rồi xuất hiện lại) thì khôi phục.
          (existing.deletedAt !== null && existing.deletedById === null) ||
          existing.externalSummary !== event.summary;
        if (!changed) return;
        const restoring = existing.deletedAt !== null && existing.deletedById === null;
        const removed = await this.db.transaction(async (tx) => {
          const [updated] = await tx.update(bookings).set({
            checkIn: event.start,
            checkOut: event.end,
            externalSummary: event.summary,
            version: sql`${bookings.version} + 1`,
            ...(restoring ? { deletedAt: null, deleteReason: null, residents: withoutDocuments(existing.residents) } : {}),
          }).where(and(eq(bookings.id, existing.id), eq(bookings.version, existing.version),
            eq(bookings.tenantId, feed.tenantId), eq(bookings.propertyId, feed.propertyId),
            eq(bookings.icalFeedId, feed.id))).returning({ id: bookings.id });
          if (!updated) return 0;
          const count = restoring ? await retireBookingImages(tx, existing) : 0;
          await this.audit.log(tx, systemActor(feed.tenantId), {
            action: restoring ? 'restore' : 'update', entityType: 'booking', entityId: existing.id,
            propertyId: feed.propertyId, snapshot: { source: 'ical', removedDocuments: count },
          });
          return count;
        });
        if (removed) void this.cleanup.run();
        result.updated++;
      } else {
        await this.db.insert(bookings).values({
          tenantId: feed.tenantId,
          propertyId: feed.propertyId,
          roomId: feed.roomId,
          kind,
          channelId: feed.channelId,
          checkIn: event.start,
          checkOut: event.end,
          externalUid: event.uid,
          externalSummary: event.summary,
          icalFeedId: feed.id,
          notes: event.description,
        });
        result.created++;
      }
      // Ghi được vào lịch → nếu trước đó từng báo trùng thì coi như đã tự xử lý.
      await this.db
        .update(syncConflicts)
        .set({ resolvedAt: sql`now()` })
        .where(
          and(
            eq(syncConflicts.icalFeedId, feed.id),
            eq(syncConflicts.externalUid, event.uid),
            isNull(syncConflicts.resolvedAt),
          ),
        );
    } catch (e) {
      if (pgErrorCode(e) !== PG_EXCLUSION_VIOLATION) throw e;
      // Ngày chặn trùng booking sẵn có: thường là booking của mình bị OTA phản hồi lại → bỏ qua.
      if (kind === 'block' && !existing) return;
      await this.recordConflict(feed, event);
      result.conflicts++;
    }
  }

  private async recordConflict(feed: FeedRow, event: IcsEvent) {
    const [other] = await this.db
      .select({
        id: bookings.id,
        guestName: bookings.guestName,
        checkIn: bookings.checkIn,
        checkOut: bookings.checkOut,
        channelName: salesChannels.name,
      })
      .from(bookings)
      .leftJoin(salesChannels, eq(salesChannels.id, bookings.channelId))
      .where(
        and(
          eq(bookings.roomId, feed.roomId),
          isNull(bookings.deletedAt),
          lt(bookings.checkIn, event.end),
          sql`${bookings.checkOut} > ${event.start}`,
          // Loại trừ chính booking của sự kiện này (nếu đã có từ lần đồng bộ trước).
          sql`(${bookings.icalFeedId} is distinct from ${feed.id} or ${bookings.externalUid} is distinct from ${event.uid})`,
        ),
      )
      .limit(1);

    const inserted = await this.db
      .insert(syncConflicts)
      .values({
        tenantId: feed.tenantId,
        roomId: feed.roomId,
        icalFeedId: feed.id,
        externalUid: event.uid,
        checkIn: event.start,
        checkOut: event.end,
        summary: event.summary,
        conflictingBookingId: other?.id ?? null,
      })
      .onConflictDoNothing()
      .returning({ id: syncConflicts.id });

    // Chỉ gửi cảnh báo lần đầu phát hiện.
    if (inserted.length === 0) return;
    const otherText = other
      ? `${other.channelName ?? 'Khóa phòng'}${other.guestName ? ` - ${other.guestName}` : ''} (${other.checkIn} → ${other.checkOut})`
      : 'một booking khác';
    await this.notifier.alert(
      [
        `⚠️ TRÙNG PHÒNG - ${feed.propertyName} / phòng ${feed.roomName}`,
        `${feed.channelName}: ${event.start} → ${event.end}${event.summary ? ` (${event.summary})` : ''}`,
        `Trùng với: ${otherText}`,
        'Vui lòng xử lý ngay (đổi phòng hoặc liên hệ kênh bán).',
      ].join('\n'),
    );
  }

  /** Sự kiện không còn trong lịch OTA → booking đã bị hủy trên kênh đó: xóa mềm (người xóa để trống = hệ thống). */
  private async cancelRemoved(feed: FeedRow, events: IcsEvent[], today: string): Promise<number> {
    const uids = events.map((e) => e.uid);
    const conditions = [
      eq(bookings.tenantId, feed.tenantId),
      eq(bookings.propertyId, feed.propertyId),
      eq(bookings.icalFeedId, feed.id),
      isNull(bookings.deletedAt),
      gte(bookings.checkOut, addDays(today, 1)),
    ];
    if (uids.length) conditions.push(notInArray(bookings.externalUid, uids));
    const cancelled = await this.db.transaction(async (tx) => {
      const rows = await tx.select({
        id: bookings.id, tenantId: bookings.tenantId, propertyId: bookings.propertyId, residents: bookings.residents,
      }).from(bookings).where(and(...conditions)).for('update');
      for (const row of rows) {
        await tx.update(bookings).set({
          deletedAt: sql`now()`, deleteReason: `Đã hủy trên ${feed.channelName}`,
          residents: withoutDocuments(row.residents), version: sql`${bookings.version} + 1`,
        }).where(and(eq(bookings.id, row.id), eq(bookings.tenantId, feed.tenantId), eq(bookings.propertyId, feed.propertyId)));
        const count = await retireBookingImages(tx, row);
        await this.audit.log(tx, systemActor(feed.tenantId), {
          action: 'delete', entityType: 'booking', entityId: row.id, propertyId: feed.propertyId,
          snapshot: { source: 'ical', removedDocuments: count },
        });
      }
      return rows.length;
    });
    if (cancelled) void this.cleanup.run();

    const openConflicts = [
      eq(syncConflicts.tenantId, feed.tenantId),
      eq(syncConflicts.icalFeedId, feed.id),
      isNull(syncConflicts.resolvedAt),
    ];
    if (uids.length) openConflicts.push(notInArray(syncConflicts.externalUid, uids));
    await this.db
      .update(syncConflicts)
      .set({ resolvedAt: sql`now()` })
      .where(and(...openConflicts));
    return cancelled;
  }
}

async function fetchIcs(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'MeStay-Calendar-Sync/1.0', Accept: 'text/calendar, */*' },
    redirect: 'follow',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Kênh trả về HTTP ${res.status}`);
  const length = Number(res.headers.get('content-length') ?? 0);
  if (length > MAX_ICS_BYTES) throw new Error('File iCal quá lớn');
  const text = await res.text();
  if (text.length > MAX_ICS_BYTES) throw new Error('File iCal quá lớn');
  return text;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]!);
    }
  });
  await Promise.all(workers);
  return results;
}
