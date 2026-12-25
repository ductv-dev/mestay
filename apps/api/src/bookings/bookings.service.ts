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
  leases,
  ne,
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
  addDays,
  diffDays,
  todayIso,
  type AuditLogEntry,
  type Booking,
  type BookingClosure,
  type BookingDetail,
  type BookingListQuery,
  type BookingReceipt,
  type GuestQuery,
  type GuestStay,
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
import { linkDocuments, residentsForUpdate, retireBookingImages, visibleResidents, withoutDocuments } from '../images/links';
import { ImageCleanup } from '../images/image-cleanup.service';
import { occupying } from '../common/occupancy';
import { fromDbLocal, toDbLocal } from '../common/local-time';
import { hhmm } from '../properties/properties.service';

const MAX_LIST = 1000;
const DUPLICATE_REF = 'Mã đặt phòng này đã được nhập cho phòng này (có thể booking đã tồn tại)';
const STALE_VERSION =
  'Booking vừa được người khác sửa. Vui lòng tải lại để xem thay đổi mới nhất rồi sửa lại.';
const NOT_FOUND = 'Không tìm thấy booking';
const USE_LEASE = 'Vui lòng quản lý hợp đồng trong mục Thuê tháng.';
const HOURLY_OVERLAP = 'Phòng đã có khách hoặc đang dọn phòng trong khung giờ này (trùng lịch)';

const creator = alias(users, 'creator');
const updater = alias(users, 'updater');
const deleter = alias(users, 'deleter');

export const bookingColumns = {
  id: bookings.id,
  propertyId: bookings.propertyId,
  propertyName: properties.name,
  propertyArchived: sql<boolean>`${properties.deletedAt} is not null`,
  roomId: bookings.roomId,
  roomName: rooms.name,
  kind: bookings.kind,
  channel: channelRefColumns,
  externalRef: bookings.externalRef,
  checkIn: bookings.checkIn,
  checkOut: bookings.checkOut,
  arrivalTime: bookings.arrivalTime,
  departureTime: bookings.departureTime,
  hourly: bookings.hourly,
  startsAt: bookings.startsAt,
  endsAt: bookings.endsAt,
  comboName: bookings.comboName,
  guestName: bookings.guestName,
  guestPhone: bookings.guestPhone,
  guestEmail: bookings.guestEmail,
  adults: bookings.adults,
  children: bookings.children,
  rateMode: bookings.rateMode,
  nightlyRate: bookings.nightlyRate,
  totalAmount: bookings.totalAmount,
  notes: bookings.notes,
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

/** Giờ nhận, giờ trả của lượt thuê giờ (null với booking theo đêm). */
export function hourlyOf(r: { hourly: boolean; startsAt: string; endsAt: string; comboName: string | null }) {
  return r.hourly ? { start: fromDbLocal(r.startsAt), end: fromDbLocal(r.endsAt), combo: r.comboName } : null;
}

export function toBooking(r: BookingRow): Booking {
  return {
    hourly: hourlyOf(r),
    id: r.id,
    propertyId: r.propertyId,
    propertyName: r.propertyName,
    roomId: r.roomId,
    roomName: r.roomName,
    kind: r.kind,
    channel: toChannelRef(r.channel),
    externalRef: r.externalRef,
    checkIn: r.checkIn,
    checkOut: r.checkOut,
    // Lượt thuê giờ không tính đêm.
    nights: r.hourly ? 0 : diffDays(r.checkIn, r.checkOut),
    arrivalTime: r.arrivalTime ? hhmm(r.arrivalTime) : null,
    departureTime: r.departureTime ? hhmm(r.departureTime) : null,
    guestName: r.guestName,
    guestPhone: r.guestPhone,
    guestEmail: r.guestEmail,
    adults: r.adults,
    children: r.children,
    rateMode: r.rateMode,
    nightlyRate: r.nightlyRate,
    totalAmount: r.totalAmount,
    notes: r.notes,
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

export { occupying };

type CreateInput = z.output<typeof bookingInputSchema>;
type UpdateInput = Partial<z.output<typeof bookingUpdateSchema>>;

interface QueryOptions {
  /** Mặc định ẩn booking đã xóa. */
  deleted?: 'exclude' | 'only' | 'include';
  order?: 'checkIn' | 'deletedAt';
  limit?: number;
}

/** Cột của lượt thuê giờ: giờ nhận/trả theo giờ địa phương, ngày đến = ngày nhận, ngày đi = hôm sau. */
function hourlyValues(stay: { start: string; end: string; combo: string | null }) {
  const checkIn = stay.start.slice(0, 10);
  return {
    hourly: true,
    startsAt: toDbLocal(stay.start),
    endsAt: toDbLocal(stay.end),
    comboName: stay.combo,
    checkIn,
    checkOut: addDays(checkIn, 1),
  };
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
    private readonly cleanup: ImageCleanup,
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

  async guests(user: TenantUser, { status }: GuestQuery): Promise<GuestStay[]> {
    const { scope, readOnly } = await this.access.propertyAccess(user);
    const today = todayIso();
    const stays = await this.db.select({
      bookingId: bookings.id, propertyId: bookings.propertyId, propertyName: properties.name,
      roomId: bookings.roomId, roomName: rooms.name, kind: bookings.kind,
      checkIn: bookings.checkIn, checkOut: bookings.checkOut,
      archived: properties.deletedAt, guestName: bookings.guestName, phone: bookings.guestPhone,
      residents: bookings.residents, occupants: leases.occupants,
    }).from(bookings)
      .innerJoin(properties, and(eq(properties.id, bookings.propertyId), eq(properties.tenantId, user.tenantId)))
      .innerJoin(rooms, and(eq(rooms.id, bookings.roomId), eq(rooms.tenantId, user.tenantId),
        eq(rooms.propertyId, bookings.propertyId)))
      .leftJoin(leases, and(eq(leases.bookingId, bookings.id), eq(leases.tenantId, user.tenantId),
        eq(leases.propertyId, bookings.propertyId)))
      .where(and(eq(bookings.tenantId, user.tenantId), this.access.propertyCondition(bookings.propertyId, scope),
        occupying(), ne(bookings.kind, 'block'),
        status === 'current' ? and(lte(bookings.checkIn, today), sql`${bookings.checkOut} > ${today}`)
          : status === 'past' ? lte(bookings.checkOut, today)
          : status === 'upcoming' ? sql`${bookings.checkIn} > ${today}` : undefined))
      .orderBy(desc(bookings.checkIn), asc(rooms.name), asc(bookings.id));
    const result: GuestStay[] = [];
    const normalize = (name: string) => name.trim().replace(/\s+/g, ' ').normalize().toLowerCase();
    for (const { residents, occupants, guestName, phone, archived, kind, ...stay } of stays) {
      if (kind === 'block') continue;
      const restricted = !!archived || readOnly.has(stay.propertyId);
      const base: GuestStay = {
        ...stay, kind, readOnly: restricted, name: guestName || 'Chưa có tên', phone,
        type: null, registeredOn: null, registeredUntil: null, visaExpiry: null,
      };
      if (restricted) {
        result.push(base);
        continue;
      }
      // Đối chiếu hai danh sách trong cùng lượt ở, không ghép người giữa các booking.
      const others = [...(occupants ?? [])];
      const primary = normalize(guestName ?? '');
      if (!residents.length || (kind === 'monthly' && primary && !residents.some((r) => normalize(r.name) === primary))) {
        result.push(base);
      }
      for (const person of residents) {
        const name = normalize(person.name);
        const index = others.findIndex((item) => normalize(item.name) === name);
        const contact = index < 0 ? null : others.splice(index, 1)[0];
        result.push({
          ...base, name: person.name, phone: contact?.phone || (name === primary ? phone : null),
          type: person.type, registeredOn: person.registeredOn, registeredUntil: person.registeredUntil,
          visaExpiry: person.type === 'foreign' ? person.visaExpiry : null,
        });
      }
      for (const person of others) {
        if (normalize(person.name) !== primary) result.push({ ...base, name: person.name, phone: person.phone || null });
      }
    }
    return result;
  }

  async list(user: TenantUser, q: BookingListQuery): Promise<Booking[]> {
    const search = q.q ? `%${q.q.replace(/[%_\\]/g, '\\$&')}%` : undefined;
    const rows = await this.query(
      user,
      [
        // Lưu trú giao với khoảng [from, to]
        lte(bookings.checkIn, q.to),
        sql`${bookings.checkOut} > ${q.from}`,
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

  private async get(user: TenantUser, id: string, includeDeleted = false) {
    const [row] = await this.query(user, [eq(bookings.id, id)], undefined, {
      deleted: includeDeleted ? 'include' : 'exclude',
    });
    if (!row) throw new NotFoundException(NOT_FOUND);
    return row;
  }

  /** Chi tiết booking: kèm việc khóa lịch trên các kênh khác và các phòng dùng chung mã đặt phòng. */
  async detail(user: TenantUser, id: string): Promise<BookingDetail> {
    // Chủ đầu tư xem được cả booking đã xóa (để khôi phục).
    const row = await this.get(user, id, user.role === 'owner');
    const booking = toBooking(row);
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
      ]);
      sameRefRooms = others.map((o) => `${o.roomName} (${o.propertyName})`);
    }
    const grants = await this.access.grants(user);
    const readOnly = row.propertyArchived || (!!grants && grants.get(booking.propertyId) !== 'edit');
    const [profile] = !readOnly && !booking.deletedAt && booking.kind === 'reservation'
      ? await this.db.select({ residents: bookings.residents }).from(bookings).where(and(
        eq(bookings.tenantId, user.tenantId), eq(bookings.propertyId, booking.propertyId),
        eq(bookings.id, id), eq(bookings.version, booking.version), isNull(bookings.deletedAt),
      ))
      : [];
    return {
      ...booking, readOnly, residents: profile ? visibleResidents(profile.residents, booking.checkOut) : undefined,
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

  /** Chỉ người đã gửi yêu cầu và còn quyền xem booking mới tra được kết quả. */
  async receipt(user: TenantUser, requestId: string): Promise<BookingReceipt> {
    const scope = await this.access.propertyScope(user);
    const [row] = await this.db
      .select({ bookingId: bookings.id })
      .from(auditLogs)
      .innerJoin(bookings, eq(bookings.id, auditLogs.entityId))
      .where(and(
        eq(auditLogs.tenantId, user.tenantId),
        eq(auditLogs.actorId, user.id),
        eq(auditLogs.entityType, 'booking'),
        eq(auditLogs.requestId, requestId),
        eq(bookings.tenantId, user.tenantId),
        this.access.propertyCondition(auditLogs.propertyId, scope),
        this.access.propertyCondition(bookings.propertyId, scope),
      ))
      .limit(1);
    return { bookingId: row?.bookingId ?? null };
  }

  async create(user: TenantUser, { requestId, hourly, ...input }: CreateInput): Promise<BookingDetail> {
    const room = await this.access.assertRoom(user, input.roomId, 'write');
    if (!room.isActive) throw new BadRequestException('Phòng đang ngừng hoạt động');
    if (input.channelId) await this.channels.assertUsable(user.tenantId, input.channelId);
    const money = resolveMoney(input.rateMode, input.nightlyRate, input.totalAmount, input.checkIn, input.checkOut);
    // Trigger cũng tính lại ngày từ giờ nhận; ghi sẵn để giá trị trả về và nhật ký khớp ngay.
    const stay = hourly ? hourlyValues(hourly) : {};

    try {
      const id = await this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(bookings)
          .values({
            ...input,
            ...money,
            ...stay,
            channelId: input.channelId ?? null,
            externalRef: input.channelId ? (input.externalRef ?? null) : null,
            tenantId: user.tenantId,
            propertyId: room.propertyId,
            createdById: user.id,
            updatedById: user.id,
          })
          .returning();
        await linkDocuments(tx, user, row!);
        await this.rebuildClosures(tx, row!);
        await this.audit.log(tx, user, {
          action: 'create',
          requestId,
          entityType: 'booking',
          entityId: row!.id,
          propertyId: row!.propertyId,
          snapshot: snapshotOf(row!),
        });
        return row!.id;
      });
      return this.detail(user, id);
    } catch (e) {
      rethrowPgError(e, { unique: DUPLICATE_REF, overlap: hourly ? HOURLY_OVERLAP : undefined });
    }
  }

  async update(user: TenantUser, id: string, input: UpdateInput): Promise<BookingDetail> {
    const { version, requestId, hourly, ...patch } = input;
    const current = await this.loadForWrite(user, id);
    if (current.kind === 'monthly') throw new BadRequestException(USE_LEASE);
    if (current.kind === 'block' && patch.residents?.length) throw new BadRequestException('Lịch khóa không có người lưu trú');
    if (hourly && !current.hourly) {
      throw new BadRequestException('Booking theo đêm không đổi được thành thuê giờ. Hãy xóa và tạo lượt thuê giờ mới.');
    }
    if (hourly === null && current.hourly) {
      throw new BadRequestException('Lượt thuê giờ không đổi được thành theo đêm. Hãy xóa và tạo booking mới.');
    }
    // Ngày của lượt thuê giờ luôn tính từ giờ nhận: bỏ ngày client gửi kèm.
    const stay = current.hourly ? hourlyValues(hourly ?? {
      start: fromDbLocal(current.startsAt), end: fromDbLocal(current.endsAt), combo: current.comboName,
    }) : null;
    if (stay) {
      patch.checkIn = stay.checkIn;
      patch.checkOut = stay.checkOut;
    }

    const checkIn = patch.checkIn ?? current.checkIn;
    const checkOut = patch.checkOut ?? current.checkOut;
    if (checkOut <= checkIn) throw new BadRequestException('Ngày đi phải sau ngày đến');

    // Ngày và phòng của booking kéo từ iCal do kênh quyết định (đồng bộ ghi đè).
    const movesStay =
      checkIn !== current.checkIn ||
      checkOut !== current.checkOut ||
      (patch.roomId !== undefined && patch.roomId !== current.roomId);
    if (current.externalUid && movesStay) {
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
    if (current.hourly && rateMode !== 'total') throw new BadRequestException('Lượt thuê giờ nhập theo tổng tiền');
    const money = resolveMoney(
      rateMode,
      patch.nightlyRate === undefined ? current.nightlyRate : patch.nightlyRate,
      patch.totalAmount ?? current.totalAmount,
      checkIn,
      checkOut,
    );

    if (patch.residents || current.residents.length) {
      patch.residents = residentsForUpdate(current, checkOut, patch.residents ?? current.residents);
    }
    let removed = 0;
    try {
      await this.db.transaction(async (tx) => {
        const [after] = await tx
          .update(bookings)
          .set({
            ...patch,
            ...money,
            ...(hourly ? stay : {}),
            channelId,
            externalRef: channelId ? patch.externalRef : null,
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

        removed = await linkDocuments(tx, user, after, current);
        const changes = diffRecords(current, after);
        if (!changes && !requestId) return;
        if (changes && (changes.roomId || changes.checkIn || changes.checkOut || changes.channelId
          || changes.startsAt || changes.endsAt)) {
          await this.rebuildClosures(tx, after);
        }
        await this.audit.log(tx, user, {
          action: 'update',
          requestId,
          entityType: 'booking',
          entityId: id,
          propertyId: after.propertyId,
          changes,
          snapshot: removed ? { removedDocuments: removed } : undefined,
        });
      });
    } catch (e) {
      rethrowPgError(e, { unique: DUPLICATE_REF, overlap: current.hourly ? HOURLY_OVERLAP : undefined });
    }
    if (removed) void this.cleanup.run();
    return this.detail(user, id);
  }

  /** Xóa mềm booking để khôi phục được lịch. Ảnh giấy tờ bị gỡ vĩnh viễn. */
  async remove(user: TenantUser, id: string, reason: string | null | undefined) {
    const current = await this.loadForWrite(user, id);
    if (current.kind === 'monthly') throw new BadRequestException(USE_LEASE);
    const removed = await this.db.transaction(async (tx) => {
      await this.access.assertPropertyAccess(user, current.propertyId, 'write', tx);
      const [deleted] = await tx
        .update(bookings)
        .set({
          residents: withoutDocuments(current.residents),
          deletedAt: sql`now()`,
          deletedById: user.id,
          deleteReason: reason ?? null,
          updatedById: user.id,
          version: sql`${bookings.version} + 1`,
        })
        .where(and(eq(bookings.id, id), eq(bookings.tenantId, user.tenantId),
          eq(bookings.propertyId, current.propertyId), eq(bookings.version, current.version), occupying()))
        .returning({ id: bookings.id });
      if (!deleted) throw new ConflictException(STALE_VERSION);
      const count = await retireBookingImages(tx, current);
      await this.audit.log(tx, user, {
        action: 'delete',
        entityType: 'booking',
        entityId: id,
        propertyId: current.propertyId,
        changes: reason ? { deleteReason: [null, reason] } : null,
        snapshot: { ...snapshotOf(current), removedDocuments: count },
      });
      return count;
    });
    if (removed) void this.cleanup.run();
  }

  async restore(user: TenantUser, id: string): Promise<BookingDetail> {
    const [current] = await this.db
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, id), eq(bookings.tenantId, user.tenantId), isNotNull(bookings.deletedAt)));
    if (!current) throw new NotFoundException('Không tìm thấy booking đã xóa');
    try {
      const removed = await this.db.transaction(async (tx) => {
        await this.access.assertPropertyAccess(user, current.propertyId, 'write', tx);
        const [restored] = await tx
          .update(bookings)
          .set({
            residents: withoutDocuments(current.residents),
            deletedAt: null,
            deletedById: null,
            deleteReason: null,
            updatedById: user.id,
            version: sql`${bookings.version} + 1`,
          })
          .where(and(eq(bookings.id, id), eq(bookings.tenantId, user.tenantId),
            eq(bookings.propertyId, current.propertyId), eq(bookings.version, current.version), isNotNull(bookings.deletedAt)))
          .returning({ id: bookings.id });
        if (!restored) throw new ConflictException(STALE_VERSION);
        const count = await retireBookingImages(tx, current);
        await this.audit.log(tx, user, {
          action: 'restore',
          entityType: 'booking',
          entityId: id,
          propertyId: current.propertyId,
          changes: { deletedAt: [current.deletedAt?.toISOString() ?? null, null] },
        });
        return count;
      });
      if (removed) void this.cleanup.run();
    } catch (e) {
      rethrowPgError(e, {
        overlap: current.hourly
          ? 'Không khôi phục được: phòng đã có khách hoặc đang dọn phòng trong khung giờ này'
          : 'Không khôi phục được: phòng đã có booking khác trong khoảng ngày này',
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
    await this.access.assertProperty(user, row.propertyId, 'write');
    return row;
  }

  /**
   * Tạo lại danh sách kênh cần khóa lịch: mọi kênh phòng đang đăng bán, trừ kênh của chính booking.
   * Gọi khi tạo booking hoặc khi đổi phòng/ngày/kênh (ngày mới phải khóa lại từ đầu).
   */
  async rebuildClosures(tx: DbExecutor, b: typeof bookings.$inferSelect) {
    await tx.delete(bookingChannelClosures).where(and(
      eq(bookingChannelClosures.tenantId, b.tenantId), eq(bookingChannelClosures.bookingId, b.id),
    ));
    if (b.checkOut <= todayIso()) return;
    const listings = await tx
      .select({ channelId: roomChannelListings.channelId })
      .from(roomChannelListings)
      .innerJoin(salesChannels, eq(salesChannels.id, roomChannelListings.channelId))
      .where(
        and(
          eq(roomChannelListings.roomId, b.roomId),
          eq(roomChannelListings.tenantId, b.tenantId),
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
