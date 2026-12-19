import {
  and, asc, bookings, desc, eq, gte, isNull, leasePeriods, leases, properties, rooms, sql,
  type Database, type DbExecutor,
} from '@mestay/db';
import {
  diffDays, leaseBill, leaseSchedule, periodPrices, todayIso,
  type LeaseChange, type LeaseContact, type LeaseDetail, type LeaseInput, type LeasePrices, type LeaseSummary,
} from '@mestay/shared';
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { BookingsService, occupying } from '../bookings/bookings.service';
import { AccessService } from '../common/access.service';
import { AuditService, diffRecords, snapshotOf } from '../common/audit.service';
import { rethrowPgError } from '../common/pg-errors';
import type { TenantUser } from '../common/request-user';
import { DB } from '../db/db.module';

type Period = typeof leasePeriods.$inferSelect;
type Scope = { bookingId: string; propertyId: string; tenantId: string };
type PeriodChange = Extract<LeaseChange, { action: 'prices' | 'bill' | 'payment' }>;

const leaseJoin = and(
  eq(leases.bookingId, bookings.id), eq(leases.tenantId, bookings.tenantId),
  eq(leases.propertyId, bookings.propertyId),
);
const periodFilter = (scope: Scope) => and(
  eq(leasePeriods.bookingId, scope.bookingId), eq(leasePeriods.propertyId, scope.propertyId),
  eq(leasePeriods.tenantId, scope.tenantId),
);
const pricesOf = ({ rent, waterRate, waterPerPerson, electricityRate, serviceFee, discount }: LeasePrices) =>
  ({ rent, waterRate, waterPerPerson, electricityRate, serviceFee, discount });

function bookingContact(contact: LeaseContact) {
  return {
    guestName: contact.guestName, guestPhone: contact.guestPhone, adults: contact.people, notes: contact.notes,
  };
}

function schedule(scope: Scope, start: string, end: string, anchorDay: number, people: number, prices: LeasePrices) {
  return leaseSchedule(start, end, anchorDay).map((dates) => ({ ...scope, ...dates, ...prices, people }));
}

function nextAnchor(periods: Period[], anchorDay: number) {
  const last = periods.at(-1)!;
  return last.end === last.fullEnd ? anchorDay : Number(last.end.slice(8));
}

function periodValues(change: PeriodChange, periods: Period[], initialMeter: number) {
  const index = periods.findIndex((period) => period.start === change.start);
  const period = periods[index];
  if (!period) throw new BadRequestException('Không tìm thấy kỳ thu');
  if (change.action === 'prices') {
    if (period.total !== null) throw new ConflictException('Kỳ đã chốt, không thể đổi đơn giá dự kiến');
    return { ...change.prices, people: change.people };
  }
  const paidAt = change.paid ? new Date() : null;
  if (change.action === 'payment') {
    if (period.total === null) throw new BadRequestException('Cần chốt tiền trước khi ghi nhận thanh toán');
    if (!!period.paidAt === change.paid) throw new ConflictException('Trạng thái thanh toán đã thay đổi');
    return { paidAt };
  }
  if (period.paidAt) throw new ConflictException('Kỳ đã thu tiền, không thể sửa');
  if (period.end > todayIso()) throw new BadRequestException('Chưa đến ngày chốt kỳ này');
  const startMeter = index === 0 ? initialMeter : periods[index - 1]!.endMeter;
  if (startMeter === null) throw new BadRequestException('Vui lòng chốt điện kỳ trước');
  const next = periods[index + 1];
  if (next && next.startMeter !== null && next.startMeter !== change.endMeter) {
    throw new BadRequestException('Kỳ sau đã chốt, không thể thay đổi chỉ số điện');
  }
  const { total, error } = leaseBill(change.prices, change.people, startMeter, change.endMeter);
  if (error) throw new BadRequestException(error);
  return { ...change.prices, people: change.people, startMeter, endMeter: change.endMeter, total, paidAt };
}

@Injectable()
export class LeasesService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly bookingsService: BookingsService,
  ) {}

  async list(user: TenantUser): Promise<LeaseSummary[]> {
    const scope = await this.access.propertyScope(user);
    return this.db.select({
      id: bookings.id, propertyId: bookings.propertyId, propertyName: properties.name,
      roomId: bookings.roomId, roomName: rooms.name,
      guestName: sql<string>`coalesce(${bookings.guestName}, '')`,
      guestPhone: sql<string>`coalesce(${bookings.guestPhone}, '')`,
      checkIn: bookings.checkIn, checkOut: bookings.checkOut, rent: leases.rent,
      nextDue: sql<string | null>`min(${leasePeriods.end}) filter (where ${leasePeriods.total} is null)::text`,
      dueCount: sql<number>`count(*) filter (where ${leasePeriods.total} is null and ${leasePeriods.end} <= ${todayIso()})::int`,
      unpaidCount: sql<number>`count(${leasePeriods.total}) filter (where ${leasePeriods.paidAt} is null)::int`,
      unpaidAmount: sql<number>`coalesce(sum(${leasePeriods.total}) filter (where ${leasePeriods.paidAt} is null), 0)::float8`,
    }).from(bookings)
      .innerJoin(leases, leaseJoin)
      .innerJoin(rooms, and(eq(rooms.id, bookings.roomId), eq(rooms.tenantId, user.tenantId)))
      .innerJoin(properties, and(eq(properties.id, bookings.propertyId), eq(properties.tenantId, user.tenantId)))
      .innerJoin(leasePeriods, and(
        eq(leasePeriods.bookingId, bookings.id), eq(leasePeriods.tenantId, user.tenantId),
        eq(leasePeriods.propertyId, bookings.propertyId),
      ))
      .where(and(
        eq(bookings.tenantId, user.tenantId), this.access.propertyCondition(bookings.propertyId, scope),
        occupying(), eq(bookings.kind, 'monthly'),
      ))
      .groupBy(bookings.id, rooms.name, properties.name, leases.rent)
      .orderBy(desc(bookings.checkOut), asc(properties.name), asc(rooms.name));
  }

  private async load(tx: DbExecutor, user: TenantUser, id: string, filter: string[] | null, write: boolean) {
    const [row] = await tx.select({
      booking: bookings, lease: leases, roomName: rooms.name, propertyName: properties.name,
      active: rooms.isActive,
    }).from(bookings)
      .innerJoin(leases, leaseJoin)
      .innerJoin(rooms, and(eq(rooms.id, bookings.roomId), eq(rooms.tenantId, user.tenantId)))
      .innerJoin(properties, and(eq(properties.id, bookings.propertyId), eq(properties.tenantId, user.tenantId)))
      .where(and(
        eq(bookings.tenantId, user.tenantId), this.access.propertyCondition(bookings.propertyId, filter),
        eq(bookings.id, id), eq(bookings.kind, 'monthly'), occupying(),
      )).for(write ? 'update' : 'share', { of: bookings });
    if (!row) throw new NotFoundException('Không tìm thấy hợp đồng');
    const periods = await tx.select().from(leasePeriods)
      .where(periodFilter(row.lease)).orderBy(asc(leasePeriods.start));
    return { ...row, periods };
  }

  async detail(user: TenantUser, id: string): Promise<LeaseDetail> {
    const { scope, readOnly } = await this.access.propertyAccess(user);
    const { booking, lease, periods, propertyName, roomName } = await this.db.transaction(
      (tx) => this.load(tx, user, id, scope, false),
    );
    return {
      id, roomName, propertyName, version: booking.version, readOnly: readOnly.has(booking.propertyId),
      roomId: booking.roomId, checkIn: booking.checkIn, checkOut: booking.checkOut,
      contact: {
        guestName: booking.guestName!, guestPhone: booking.guestPhone!, people: booking.adults,
        whatsapp: lease.whatsapp, notes: booking.notes ?? '', occupants: lease.occupants,
      },
      prices: pricesOf(lease), initialMeter: lease.initialMeter, anchorDay: nextAnchor(periods, lease.anchorDay),
      periods: periods.map((period, index) => ({
        start: period.start, end: period.end, fullEnd: period.fullEnd, people: period.people,
        prices: period.total === null ? periodPrices(pricesOf(period), period) : pricesOf(period),
        monthlyPrices: period.total === null ? pricesOf(period) : null,
        startMeter: index === 0 ? lease.initialMeter : periods[index - 1]!.endMeter,
        endMeter: period.endMeter, total: period.total, paidAt: period.paidAt?.toISOString() ?? null,
      })),
    };
  }

  async create(user: TenantUser, input: LeaseInput) {
    const room = await this.access.assertRoom(user, input.roomId, 'write');
    if (!room.isActive) throw new BadRequestException('Phòng đang ngừng hoạt động');
    if (room.rentalMode === 'daily') throw new BadRequestException('Phòng này chỉ cho thuê theo ngày');
    const { roomId, checkIn, checkOut, contact, prices, initialMeter } = input;
    const { tenantId, propertyId } = room;
    const anchorDay = Number(checkIn.slice(8));
    try {
      return await this.db.transaction(async (tx) => {
        const [booking] = await tx.insert(bookings).values({
          roomId, tenantId, propertyId, checkIn, checkOut, kind: 'monthly', ...bookingContact(contact),
          createdById: user.id, updatedById: user.id,
        }).returning();
        const scope = { tenantId, propertyId, bookingId: booking!.id };
        await tx.insert(leases).values({
          ...scope, ...prices, anchorDay, initialMeter, whatsapp: contact.whatsapp, occupants: contact.occupants,
        });
        await tx.insert(leasePeriods).values(schedule(scope, checkIn, checkOut, anchorDay, contact.people, prices));
        await this.bookingsService.rebuildClosures(tx, booking!);
        await this.audit.log(tx, user, {
          action: 'create', entityType: 'booking', entityId: booking!.id, propertyId,
          snapshot: { ...snapshotOf(booking!), lease: input },
        });
        return { id: booking!.id };
      });
    } catch (error) {
      rethrowPgError(error);
    }
  }

  async change(user: TenantUser, id: string, change: LeaseChange) {
    const filter = await this.access.propertyScope(user);
    try {
      return await this.db.transaction(async (tx) => {
        const { booking, lease, periods, active } = await this.load(tx, user, id, filter, true);
        const { propertyId, tenantId } = booking;
        await this.access.assertPropertyAccess(user, propertyId, 'write', tx);
        if (booking.version !== change.version) {
          throw new ConflictException('Hợp đồng vừa thay đổi. Hãy đóng và mở lại để xem bản mới.');
        }
        const scope = { tenantId, propertyId, bookingId: id };
        const target = and(eq(leases.tenantId, tenantId), eq(leases.propertyId, propertyId), eq(leases.bookingId, id));
        const periodTarget = periodFilter(scope);
        const patch: Partial<typeof bookings.$inferInsert> = { version: booking.version + 1, updatedById: user.id };
        const lastBilled = periods.findLast((period) => period.total !== null);
        let changes = null;

        switch (change.action) {
          case 'edit': {
            if (lastBilled && change.initialMeter !== lease.initialMeter) {
              throw new BadRequestException('Đã chốt tiền, không thể đổi chỉ số điện ban đầu');
            }
            const { contact, initialMeter, prices } = change;
            Object.assign(patch, bookingContact(contact));
            const fields = { ...prices, initialMeter, whatsapp: contact.whatsapp, occupants: contact.occupants };
            changes = diffRecords({ ...booking, ...lease }, { ...patch, ...fields });
            await tx.update(leases).set(fields).where(target);
            const defaults = diffRecords(
              { ...pricesOf(lease), people: booking.adults }, { ...prices, people: contact.people },
            );
            if (defaults) {
              const updates = Object.fromEntries(Object.entries(defaults).map(([key, [, value]]) => [key, value]));
              await tx.update(leasePeriods).set(updates).where(and(periodTarget, isNull(leasePeriods.total)));
            }
            break;
          }
          case 'extend': {
            if (!active) throw new BadRequestException('Phòng đã ngừng hoạt động');
            if (change.checkOut <= booking.checkOut || diffDays(booking.checkOut, change.checkOut) > 3660) {
              throw new BadRequestException('Ngày mới phải sau ngày kết thúc và gia hạn tối đa 10 năm mỗi lần');
            }
            patch.checkOut = change.checkOut;
            const anchorDay = nextAnchor(periods, lease.anchorDay);
            await tx.update(leases).set({ anchorDay, ...change.prices }).where(target);
            await tx.insert(leasePeriods).values(schedule(
              scope, booking.checkOut, change.checkOut, anchorDay, booking.adults, change.prices,
            ));
            changes = diffRecords({ ...booking, ...lease }, { ...patch, ...change.prices });
            break;
          }
          case 'shorten': {
            const end = change.checkOut;
            if (end <= booking.checkIn || end >= booking.checkOut || (lastBilled && end < lastBilled.end)) {
              throw new BadRequestException('Ngày trả sớm phải trong hợp đồng và không được cắt kỳ đã chốt');
            }
            patch.checkOut = end;
            await tx.delete(leasePeriods).where(and(periodTarget, isNull(leasePeriods.total), gte(leasePeriods.start, end)));
            const last = periods.find((period) => period.start < end && period.end >= end)!;
            if (last.end > end) {
              await tx.update(leasePeriods).set({ end }).where(and(periodTarget, eq(leasePeriods.start, last.start)));
            }
            await tx.update(leases).set({ anchorDay: Number(end.slice(8)) }).where(target);
            changes = diffRecords(booking, patch);
            break;
          }
          case 'cancel': {
            if (lastBilled) throw new ConflictException('Đã chốt tiền. Hãy dùng trả phòng sớm.');
            Object.assign(patch, { deletedAt: new Date(), deletedById: user.id, deleteReason: change.reason });
            changes = diffRecords(booking, patch);
            break;
          }
          case 'prices':
          case 'payment':
          case 'bill': {
            const values = periodValues(change, periods, lease.initialMeter);
            await tx.update(leasePeriods).set(values).where(and(periodTarget, eq(leasePeriods.start, change.start)));
            changes = diffRecords(periods.find((period) => period.start === change.start)!, values);
            break;
          }
        }
        const [after] = await tx.update(bookings).set(patch).where(and(
          eq(bookings.id, id), eq(bookings.tenantId, tenantId), eq(bookings.propertyId, propertyId), occupying(),
        )).returning();
        if (patch.checkOut) await this.bookingsService.rebuildClosures(tx, after!);
        await this.audit.log(tx, user, {
          action: change.action === 'cancel' ? 'delete' : 'update',
          entityType: 'booking', entityId: id, propertyId, changes, snapshot: change,
        });
        return { id };
      });
    } catch (error) {
      rethrowPgError(error);
    }
  }
}
