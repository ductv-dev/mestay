import {
  and,
  asc,
  bookings,
  eq,
  ilike,
  lte,
  or,
  properties,
  rooms,
  sql,
  type Database,
  type SQL,
} from '@mestay/db';
import {
  diffDays,
  type Booking,
  type BookingListQuery,
  type bookingInputSchema,
  type bookingUpdateSchema,
} from '@mestay/shared';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { z } from 'zod';
import { AccessService } from '../common/access.service';
import { rethrowPgError } from '../common/pg-errors';
import type { TenantUser } from '../common/request-user';
import { DB } from '../db/db.module';

const MAX_LIST = 1000;
const DUPLICATE_REF = 'Mã đặt phòng này đã được nhập cho kênh đó (có thể booking đã tồn tại)';

export const bookingColumns = {
  id: bookings.id,
  propertyId: bookings.propertyId,
  propertyName: properties.name,
  roomId: bookings.roomId,
  roomName: rooms.name,
  kind: bookings.kind,
  source: bookings.source,
  status: bookings.status,
  checkIn: bookings.checkIn,
  checkOut: bookings.checkOut,
  guestName: bookings.guestName,
  guestPhone: bookings.guestPhone,
  guestEmail: bookings.guestEmail,
  guestsCount: bookings.guestsCount,
  totalAmount: bookings.totalAmount,
  paidAmount: bookings.paidAmount,
  notes: bookings.notes,
  externalRef: bookings.externalRef,
  icalFeedId: bookings.icalFeedId,
  externalUid: bookings.externalUid,
  createdAt: bookings.createdAt,
};

export function toBooking(r: {
  id: string;
  propertyId: string;
  propertyName: string;
  roomId: string;
  roomName: string;
  kind: Booking['kind'];
  source: Booking['source'];
  status: Booking['status'];
  checkIn: string;
  checkOut: string;
  guestName: string | null;
  guestPhone: string | null;
  guestEmail: string | null;
  guestsCount: number | null;
  totalAmount: number;
  paidAmount: number;
  notes: string | null;
  externalRef: string | null;
  icalFeedId: string | null;
  externalUid: string | null;
  createdAt: Date;
}): Booking {
  const { icalFeedId: _feed, externalUid, createdAt, ...rest } = r;
  return {
    ...rest,
    createdAt: createdAt.toISOString(),
    nights: diffDays(r.checkIn, r.checkOut),
    imported: externalUid !== null,
  };
}

@Injectable()
export class BookingsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly access: AccessService,
  ) {}

  /** Truy vấn booking kèm tên tòa/phòng, có lọc theo tenant và phạm vi tòa. */
  async query(user: TenantUser, conditions: (SQL | undefined)[], propertyId?: string) {
    const filter = await this.access.resolvePropertyFilter(user, propertyId);
    return this.db
      .select(bookingColumns)
      .from(bookings)
      .innerJoin(rooms, eq(rooms.id, bookings.roomId))
      .innerJoin(properties, eq(properties.id, bookings.propertyId))
      .where(
        and(
          eq(bookings.tenantId, user.tenantId),
          this.access.propertyCondition(bookings.propertyId, filter),
          ...conditions,
        ),
      )
      .orderBy(asc(bookings.checkIn), asc(properties.name), asc(rooms.sortOrder))
      .limit(MAX_LIST);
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
        q.source ? eq(bookings.source, q.source) : undefined,
        search
          ? or(ilike(bookings.guestName, search), ilike(bookings.guestPhone, search), ilike(bookings.externalRef, search), ilike(rooms.name, search))
          : undefined,
      ],
      q.propertyId,
    );
    return rows.map(toBooking);
  }

  async get(user: TenantUser, id: string): Promise<Booking> {
    const [row] = await this.query(user, [eq(bookings.id, id)]);
    if (!row) throw new NotFoundException('Không tìm thấy booking');
    return toBooking(row);
  }

  async create(user: TenantUser, input: z.output<typeof bookingInputSchema>): Promise<Booking> {
    const room = await this.access.assertRoom(user, input.roomId);
    if (!room.isActive) throw new BadRequestException('Phòng đang ngừng hoạt động');
    try {
      const [row] = await this.db
        .insert(bookings)
        .values({
          ...input,
          tenantId: user.tenantId,
          propertyId: room.propertyId,
          createdById: user.id,
        })
        .returning({ id: bookings.id });
      return this.get(user, row!.id);
    } catch (e) {
      rethrowPgError(e, { unique: DUPLICATE_REF });
    }
  }

  async update(
    user: TenantUser,
    id: string,
    input: Partial<z.output<typeof bookingUpdateSchema>>,
  ): Promise<Booking> {
    const current = await this.get(user, id);
    const checkIn = input.checkIn ?? current.checkIn;
    const checkOut = input.checkOut ?? current.checkOut;
    if (checkOut <= checkIn) throw new BadRequestException('Ngày trả phòng phải sau ngày nhận phòng');

    // Ngày và phòng của booking OTA do kênh quyết định (đồng bộ ghi đè), chỉ sửa được thông tin khách và tiền.
    const movesStay =
      (input.checkIn && input.checkIn !== current.checkIn) ||
      (input.checkOut && input.checkOut !== current.checkOut) ||
      (input.roomId && input.roomId !== current.roomId);
    if (current.imported && movesStay && current.status !== 'cancelled') {
      throw new BadRequestException(
        'Booking từ OTA: đổi ngày trên kênh bán, hệ thống sẽ tự cập nhật. Muốn đổi phòng hãy tạo booking mới.',
      );
    }

    let propertyId = current.propertyId;
    if (input.roomId && input.roomId !== current.roomId) {
      const room = await this.access.assertRoom(user, input.roomId);
      propertyId = room.propertyId;
    }
    try {
      await this.db
        .update(bookings)
        .set({
          ...input,
          propertyId,
          cancelledAt: input.status === 'cancelled' && current.status !== 'cancelled' ? sql`now()` : undefined,
        })
        .where(and(eq(bookings.id, id), eq(bookings.tenantId, user.tenantId)));
    } catch (e) {
      rethrowPgError(e, { unique: DUPLICATE_REF });
    }
    return this.get(user, id);
  }

  async cancel(user: TenantUser, id: string): Promise<Booking> {
    return this.update(user, id, { status: 'cancelled' });
  }
}
