import {
  alias,
  and,
  asc,
  auditLogs,
  bookingChannelClosures,
  bookings,
  desc,
  eq,
  ilike,
  isNotNull,
  isNull,
  lte,
  ne,
  notInArray,
  or,
  properties,
  roomChannelListings,
  rooms,
  salesChannels,
  sql,
  users,
  type Database,
  type DbExecutor,
  type SQL,
} from '@mestay/db';
import {
  diffDays,
  RELEASED_STATUSES,
  todayIso,
  type AuditLogEntry,
  type Booking,
  type BookingClosure,
  type BookingDetail,
  type BookingListQuery,
  type DeletedBooking,
  type bookingInputSchema,
  type bookingUpdateSchema,
} from '@mestay/shared';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { z } from 'zod';
import { AccessService } from '../common/access.service';
import { AuditService, diffRecords, snapshotOf } from '../common/audit.service';
import { rethrowPgError } from '../common/pg-errors';
import type { TenantUser } from '../common/request-user';
import { channelRefColumns, ChannelsService, toChannelRef } from '../channels/channels.service';
import { DB } from '../db/db.module';
import { hhmm } from '../properties/properties.service';

const MAX_LIST = 1000;
const DUPLICATE_REF = 'Mã đặt phòng này đã được nhập cho phòng này (có thể booking đã tồn tại)';
const STALE_VERSION =
  'Booking vừa được người khác sửa. Vui lòng tải lại để xem thay đổi mới nhất rồi sửa lại.';
const NOT_FOUND = 'Không tìm thấy booking';

const creator = alias(users, 'creator');
const updater = alias(users, 'updater');
const deleter = alias(users, 'deleter');

export const bookingColumns = {
  id: bookings.id,
  propertyId: bookings.propertyId,
  propertyName: properties.name,
  roomId: bookings.roomId,
  roomName: rooms.name,
  kind: bookings.kind,
  status: bookings.status,
  channel: channelRefColumns,
  externalRef: bookings.externalRef,
  checkIn: bookings.checkIn,
  checkOut: bookings.checkOut,
  arrivalTime: bookings.arrivalTime,
  departureTime: bookings.departureTime,
  holdUntil: bookings.holdUntil,
  guestName: bookings.guestName,
  guestPhone: bookings.guestPhone,
  guestEmail: bookings.guestEmail,
  adults: bookings.adults,
  children: bookings.children,
  rateMode: bookings.rateMode,
  nightlyRate: bookings.nightlyRate,
  totalAmount: bookings.totalAmount,
  paidAmount: bookings.paidAmount,
  notes: bookings.notes,
  cancelReason: bookings.cancelReason,
  cancelledAt: bookings.cancelledAt,
  deletedAt: bookings.deletedAt,
  deleteReason: bookings.deleteReason,
  createdByName: creator.fullName,
  updatedByName: updater.fullName,
  deletedByName: deleter.fullName,
  version: bookings.version,
  externalUid: bookings.externalUid,
  createdAt: bookings.createdAt,
  updatedAt: bookings.updatedAt,
};

type BookingRow = Awaited<ReturnType<BookingsService['query']>>[number];

const iso = (d: Date | null) => d?.toISOString() ?? null;

export function toBooking(r: BookingRow): Booking {
  return {
    id: r.id,
    propertyId: r.propertyId,
    propertyName: r.propertyName,
    roomId: r.roomId,
    roomName: r.roomName,
    kind: r.kind,
    status: r.status,
    channel: toChannelRef(r.channel),
    externalRef: r.externalRef,
    checkIn: r.checkIn,
    checkOut: r.checkOut,
    nights: diffDays(r.checkIn, r.checkOut),
    arrivalTime: r.arrivalTime ? hhmm(r.arrivalTime) : null,
    departureTime: r.departureTime ? hhmm(r.departureTime) : null,
    holdUntil: iso(r.holdUntil),
    guestName: r.guestName,
    guestPhone: r.guestPhone,
    guestEmail: r.guestEmail,
    adults: r.adults,
    children: r.children,
    rateMode: r.rateMode,
    nightlyRate: r.nightlyRate,
    totalAmount: r.totalAmount,
    paidAmount: r.paidAmount,
    notes: r.notes,
    cancelReason: r.cancelReason,
    cancelledAt: iso(r.cancelledAt),
    deletedAt: iso(r.deletedAt),
    deleteReason: r.deleteReason,
    createdByName: r.createdByName,
    updatedByName: r.updatedByName,
    version: r.version,
    imported: r.externalUid !== null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

/** Booking còn chiếm phòng: chưa hủy, không phải no-show, chưa xóa. */
export const occupying = (): SQL =>
  and(notInArray(bookings.status, [...RELEASED_STATUSES]), isNull(bookings.deletedAt))!;

type CreateInput = z.output<typeof bookingInputSchema>;
type UpdateInput = Partial<z.output<typeof bookingUpdateSchema>>;

interface QueryOptions {
  /** Mặc định ẩn booking đã xóa. */
  deleted?: 'exclude' | 'only' | 'include';
  order?: 'checkIn' | 'deletedAt';
  limit?: number;
}

/**
 * Tính lại tiền theo cách nhập:
 *  - per_night: tổng = giá mỗi đêm × số đêm (database cũng kiểm tra điều này)
 *  - total: bỏ giá mỗi đêm
 */
function resolveMoney(
  rateMode: 'total' | 'per_night',
  nightlyRate: number | null | undefined,
  totalAmount: number,
  checkIn: string,
  checkOut: string,
) {
  if (rateMode === 'per_night') {
    if (nightlyRate == null) throw new BadRequestException('Nhập giá mỗi đêm');
    return { nightlyRate, totalAmount: nightlyRate * diffDays(checkIn, checkOut) };
  }
  return { nightlyRate: null, totalAmount };
}

@Injectable()
export class BookingsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly channels: ChannelsService,
  ) {}

  /** Truy vấn booking kèm tên tòa/phòng/kênh/người nhập, có lọc theo tenant và phạm vi tòa. */
  async query(
    user: TenantUser,
    conditions: (SQL | undefined)[],
    propertyId?: string,
    opts: QueryOptions = {},
  ) {
    const filter = await this.access.resolvePropertyFilter(user, propertyId);
    const deleted = opts.deleted ?? 'exclude';
    return this.db
      .select(bookingColumns)
      .from(bookings)
      .innerJoin(rooms, eq(rooms.id, bookings.roomId))
      .innerJoin(properties, eq(properties.id, bookings.propertyId))
      .leftJoin(salesChannels, eq(salesChannels.id, bookings.channelId))
      .leftJoin(creator, eq(creator.id, bookings.createdById))
      .leftJoin(updater, eq(updater.id, bookings.updatedById))
      .leftJoin(deleter, eq(deleter.id, bookings.deletedById))
      .where(
        and(
          eq(bookings.tenantId, user.tenantId),
          this.access.propertyCondition(bookings.propertyId, filter),
          deleted === 'exclude' ? isNull(bookings.deletedAt) : undefined,
          deleted === 'only' ? isNotNull(bookings.deletedAt) : undefined,
          ...conditions,
        ),
      )
      .orderBy(
        ...(opts.order === 'deletedAt'
          ? [desc(bookings.deletedAt)]
          : [asc(bookings.checkIn), asc(properties.sortOrder), asc(rooms.sortOrder)]),
      )
      .limit(opts.limit ?? MAX_LIST);
  }

  async list(user: TenantUser, q: BookingListQuery): Promise<Booking[]> {
    const search = q.q ? `%${q.q.replace(/[%_\\]/g, '\\$&')}%` : undefined;
    const rows = await this.query(
      user,
      [
        // Lưu trú giao với khoảng [from, to]
        lte(bookings.checkIn, q.to),
        sql`${bookings.checkOut} > ${q.from}`,
        q.status ? eq(bookings.status, q.status) : undefined,
        q.channelId ? eq(bookings.channelId, q.channelId) : undefined,
        search
          ? or(
              ilike(bookings.guestName, search),
              ilike(bookings.guestPhone, search),
              ilike(bookings.externalRef, search),
              ilike(rooms.name, search),
            )
          : undefined,
      ],
      q.propertyId,
    );
    return rows.map(toBooking);
  }

  async get(user: TenantUser, id: string, includeDeleted = false): Promise<Booking> {
    const [row] = await this.query(user, [eq(bookings.id, id)], undefined, {
      deleted: includeDeleted ? 'include' : 'exclude',
    });
    if (!row) throw new NotFoundException(NOT_FOUND);
    return toBooking(row);
  }

  /** Chi tiết booking: kèm việc khóa lịch trên các kênh khác và các phòng dùng chung mã đặt phòng. */
  async detail(user: TenantUser, id: string): Promise<BookingDetail> {
    // Chủ đầu tư xem được cả booking đã xóa (để khôi phục).
    const booking = await this.get(user, id, user.role === 'owner');
    const closer = alias(users, 'closer');
    const closures = await this.db
      .select({
        channel: channelRefColumns,
        closedAt: bookingChannelClosures.closedAt,
        closedByName: closer.fullName,
        reopenedAt: bookingChannelClosures.reopenedAt,
      })
      .from(bookingChannelClosures)
      .innerJoin(salesChannels, eq(salesChannels.id, bookingChannelClosures.channelId))
      .leftJoin(closer, eq(closer.id, bookingChannelClosures.closedById))
      .where(eq(bookingChannelClosures.bookingId, id))
      .orderBy(asc(salesChannels.sortOrder));

    let sameRefRooms: string[] = [];
    if (booking.externalRef && booking.channel) {
      const others = await this.query(user, [
        eq(bookings.channelId, booking.channel.id),
        eq(bookings.externalRef, booking.externalRef),
        ne(bookings.id, id),
        ne(bookings.status, 'cancelled'),
      ]);
      sameRefRooms = others.map((o) => `${o.roomName} (${o.propertyName})`);
    }
    return {
      ...booking,
      closures: closures.map(
        (c): BookingClosure => ({
          channel: toChannelRef(c.channel)!,
          closedAt: iso(c.closedAt),
          closedByName: c.closedByName,
          reopenedAt: iso(c.reopenedAt),
        }),
      ),
      sameRefRooms,
    };
  }

  async create(user: TenantUser, input: CreateInput): Promise<BookingDetail> {
    const room = await this.access.assertRoom(user, input.roomId, 'write');
    if (!room.isActive) throw new BadRequestException('Phòng đang ngừng hoạt động');
    if (input.channelId) await this.channels.assertUsable(user.tenantId, input.channelId);
    const money = resolveMoney(input.rateMode, input.nightlyRate, input.totalAmount, input.checkIn, input.checkOut);

    try {
      const id = await this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(bookings)
          .values({
            ...input,
            ...money,
            channelId: input.channelId ?? null,
            externalRef: input.channelId ? (input.externalRef ?? null) : null,
            holdUntil: input.status === 'tentative' && input.holdUntil ? new Date(input.holdUntil) : null,
            tenantId: user.tenantId,
            propertyId: room.propertyId,
            createdById: user.id,
            updatedById: user.id,
          })
          .returning();
        await this.rebuildClosures(tx, row!);
        await this.audit.log(tx, user, {
          action: 'create',
          entityType: 'booking',
          entityId: row!.id,
          propertyId: row!.propertyId,
          snapshot: snapshotOf(row!),
        });
        return row!.id;
      });
      return this.detail(user, id);
    } catch (e) {
      rethrowPgError(e, { unique: DUPLICATE_REF });
    }
  }

  async update(user: TenantUser, id: string, input: UpdateInput): Promise<BookingDetail> {
    const { version, ...patch } = input;
    const current = await this.loadForWrite(user, id);

    const checkIn = patch.checkIn ?? current.checkIn;
    const checkOut = patch.checkOut ?? current.checkOut;
    if (checkOut <= checkIn) throw new BadRequestException('Ngày đi phải sau ngày đến');

    // Ngày và phòng của booking kéo từ iCal do kênh quyết định (đồng bộ ghi đè).
    const movesStay =
      checkIn !== current.checkIn ||
      checkOut !== current.checkOut ||
      (patch.roomId !== undefined && patch.roomId !== current.roomId);
    if (current.externalUid && movesStay && current.status !== 'cancelled') {
      throw new BadRequestException(
        'Booking đồng bộ từ OTA: đổi ngày trên kênh bán, hệ thống sẽ tự cập nhật. Muốn đổi phòng hãy tạo booking mới.',
      );
    }

    let propertyId = current.propertyId;
    if (patch.roomId && patch.roomId !== current.roomId) {
      const room = await this.access.assertRoom(user, patch.roomId, 'write');
      if (!room.isActive) throw new BadRequestException('Phòng đang ngừng hoạt động');
      propertyId = room.propertyId;
    }

    const channelId = patch.channelId === undefined ? current.channelId : patch.channelId;
    if (channelId && channelId !== current.channelId) {
      await this.channels.assertUsable(user.tenantId, channelId);
    }
    if (current.kind === 'reservation' && !channelId) throw new BadRequestException('Chọn kênh bán');
    const guestName = patch.guestName === undefined ? current.guestName : patch.guestName;
    if (current.kind === 'reservation' && !guestName) {
      throw new BadRequestException('Vui lòng nhập tên khách');
    }

    const rateMode = patch.rateMode ?? current.rateMode;
    const money = resolveMoney(
      rateMode,
      patch.nightlyRate === undefined ? current.nightlyRate : patch.nightlyRate,
      patch.totalAmount ?? current.totalAmount,
      checkIn,
      checkOut,
    );

    const status = patch.status ?? current.status;
    const statusFields =
      status === 'cancelled' && current.status !== 'cancelled'
        ? { cancelledAt: sql`now()`, cancelledById: user.id }
        : status !== 'cancelled' && current.status === 'cancelled'
          ? { cancelledAt: null, cancelledById: null, cancelReason: null }
          : {};

    const { holdUntil, ...rest } = patch;
    try {
      await this.db.transaction(async (tx) => {
        const [after] = await tx
          .update(bookings)
          .set({
            ...rest,
            ...money,
            ...statusFields,
            channelId,
            externalRef: channelId ? rest.externalRef : null,
            holdUntil:
              status !== 'tentative'
                ? null
                : holdUntil === undefined
                  ? undefined
                  : holdUntil
                    ? new Date(holdUntil)
                    : null,
            propertyId,
            updatedById: user.id,
            version: sql`${bookings.version} + 1`,
          })
          .where(
            and(
              eq(bookings.id, id),
              eq(bookings.tenantId, user.tenantId),
              eq(bookings.version, version!),
              isNull(bookings.deletedAt),
            ),
          )
          .returning();
        if (!after) throw new ConflictException(STALE_VERSION);

        const changes = diffRecords(current, after);
        if (!changes) return;
        if (changes.roomId || changes.checkIn || changes.checkOut || changes.channelId) {
          await this.rebuildClosures(tx, after);
        }
        await this.audit.log(tx, user, {
          action: changes.status && after.status === 'cancelled' ? 'cancel' : 'update',
          entityType: 'booking',
          entityId: id,
          propertyId: after.propertyId,
          changes,
        });
      });
    } catch (e) {
      rethrowPgError(e, { unique: DUPLICATE_REF });
    }
    return this.detail(user, id);
  }

  async cancel(user: TenantUser, id: string, reason: string | null | undefined): Promise<BookingDetail> {
    const current = await this.loadForWrite(user, id);
    if (current.status === 'cancelled') throw new BadRequestException('Booking đã hủy trước đó');
    await this.db.transaction(async (tx) => {
      await tx
        .update(bookings)
        .set({
          status: 'cancelled',
          cancelReason: reason ?? null,
          cancelledAt: sql`now()`,
          cancelledById: user.id,
          updatedById: user.id,
          version: sql`${bookings.version} + 1`,
        })
        .where(eq(bookings.id, id));
      await this.audit.log(tx, user, {
        action: 'cancel',
        entityType: 'booking',
        entityId: id,
        propertyId: current.propertyId,
        changes: {
          status: [current.status, 'cancelled'],
          ...(reason ? { cancelReason: [current.cancelReason, reason] } : {}),
        },
      });
    });
    return this.detail(user, id);
  }

  /** Xóa mềm: booking ẩn khỏi lịch và báo cáo, nhả phòng, chủ đầu tư khôi phục được. */
  async remove(user: TenantUser, id: string, reason: string | null | undefined) {
    const current = await this.loadForWrite(user, id);
    await this.db.transaction(async (tx) => {
      await tx
        .update(bookings)
        .set({
          deletedAt: sql`now()`,
          deletedById: user.id,
          deleteReason: reason ?? null,
          updatedById: user.id,
          version: sql`${bookings.version} + 1`,
        })
        .where(eq(bookings.id, id));
      await this.audit.log(tx, user, {
        action: 'delete',
        entityType: 'booking',
        entityId: id,
        propertyId: current.propertyId,
        changes: reason ? { deleteReason: [null, reason] } : null,
        snapshot: snapshotOf(current),
      });
    });
  }

  async restore(user: TenantUser, id: string): Promise<BookingDetail> {
    const [current] = await this.db
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, id), eq(bookings.tenantId, user.tenantId), isNotNull(bookings.deletedAt)));
    if (!current) throw new NotFoundException('Không tìm thấy booking đã xóa');
    try {
      await this.db.transaction(async (tx) => {
        await tx
          .update(bookings)
          .set({
            deletedAt: null,
            deletedById: null,
            deleteReason: null,
            updatedById: user.id,
            version: sql`${bookings.version} + 1`,
          })
          .where(eq(bookings.id, id));
        await this.audit.log(tx, user, {
          action: 'restore',
          entityType: 'booking',
          entityId: id,
          propertyId: current.propertyId,
          changes: { deletedAt: [current.deletedAt?.toISOString() ?? null, null] },
        });
      });
    } catch (e) {
      rethrowPgError(e, {
        overlap: 'Không khôi phục được: phòng đã có booking khác trong khoảng ngày này',
        unique: 'Không khôi phục được: mã đặt phòng này đã được nhập lại ở booking khác',
      });
    }
    return this.detail(user, id);
  }

  async listDeleted(user: TenantUser, limit: number): Promise<DeletedBooking[]> {
    const rows = await this.query(user, [], undefined, { deleted: 'only', order: 'deletedAt', limit });
    return rows.map((r) => ({ ...toBooking(r), deletedByName: r.deletedByName }));
  }

  async history(user: TenantUser, id: string): Promise<AuditLogEntry[]> {
    await this.get(user, id, user.role === 'owner');
    const rows = await this.db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        actorName: auditLogs.actorName,
        actorRole: auditLogs.actorRole,
        changes: auditLogs.changes,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.tenantId, user.tenantId),
          eq(auditLogs.entityType, 'booking'),
          eq(auditLogs.entityId, id),
        ),
      )
      .orderBy(asc(auditLogs.createdAt), asc(auditLogs.id));
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  }

  /** Đánh dấu đã khóa (hoặc mở lại) lịch trên một kênh khác cho booking này. */
  async setClosure(user: TenantUser, id: string, channelId: string, closed: boolean) {
    const current = await this.loadForWrite(user, id);
    await this.db.transaction(async (tx) => {
      const [row] = await tx
        .update(bookingChannelClosures)
        .set(
          closed
            ? { closedAt: sql`now()`, closedById: user.id, reopenedAt: null, reopenedById: null }
            : { closedAt: null, closedById: null },
        )
        .where(
          and(
            eq(bookingChannelClosures.bookingId, id),
            eq(bookingChannelClosures.channelId, channelId),
          ),
        )
        .returning();
      if (!row) throw new NotFoundException('Booking này không cần khóa lịch trên kênh đó');
      await this.audit.log(tx, user, {
        action: closed ? 'close_channel' : 'reopen_channel',
        entityType: 'booking',
        entityId: id,
        propertyId: current.propertyId,
        changes: { channelId: [null, channelId] },
      });
    });
    return this.detail(user, id);
  }

  /** Bản ghi gốc để sửa: kiểm tra tenant, quyền sửa tòa, chưa bị xóa. */
  private async loadForWrite(user: TenantUser, id: string) {
    const [row] = await this.db
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, id), eq(bookings.tenantId, user.tenantId), isNull(bookings.deletedAt)));
    if (!row) throw new NotFoundException(NOT_FOUND);
    await this.access.assertPropertyAccess(user, row.propertyId, 'write');
    return row;
  }

  /**
   * Tạo lại danh sách kênh cần khóa lịch: mọi kênh phòng đang đăng bán, trừ kênh của chính booking.
   * Gọi khi tạo booking hoặc khi đổi phòng/ngày/kênh (ngày mới phải khóa lại từ đầu).
   */
  private async rebuildClosures(tx: DbExecutor, b: typeof bookings.$inferSelect) {
    await tx.delete(bookingChannelClosures).where(eq(bookingChannelClosures.bookingId, b.id));
    if (b.checkOut <= todayIso()) return;
    const listings = await tx
      .select({ channelId: roomChannelListings.channelId })
      .from(roomChannelListings)
      .innerJoin(salesChannels, eq(salesChannels.id, roomChannelListings.channelId))
      .where(
        and(
          eq(roomChannelListings.roomId, b.roomId),
          eq(roomChannelListings.isActive, true),
          eq(salesChannels.isActive, true),
          b.channelId ? ne(roomChannelListings.channelId, b.channelId) : undefined,
        ),
      );
    if (!listings.length) return;
    await tx.insert(bookingChannelClosures).values(
      listings.map((l) => ({ bookingId: b.id, channelId: l.channelId, tenantId: b.tenantId })),
    );
  }
}
