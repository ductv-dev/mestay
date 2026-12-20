import {
  and, asc, bookings, desc, eq, gte, isNotNull, isNull, leasePeriods, leases, properties, rooms, sql,
  type AuditChanges, type Database, type DbExecutor,
} from '@mestay/db';
import {
  addDays, collectionAmounts, diffDays, lastBillingDay, leaseBill, leaseSchedule, nextLeaseBill, periodPrices, todayIso,
  type PaymentOption,
  type InvoiceHeader, type LeasePayment, type LeasePaymentsQuery,
  type LeaseChange, type LeaseContact, type LeaseDetail, type LeaseInput, type LeasePrices, type LeaseSummary,
} from '@mestay/shared';
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { BookingsService, occupying } from '../bookings/bookings.service';
import { AccessService } from '../common/access.service';
import { AuditService, diffRecords, snapshotOf } from '../common/audit.service';
import { rethrowPgError } from '../common/pg-errors';
import type { TenantUser } from '../common/request-user';
import { DB } from '../db/db.module';
import { readPaymentOptions } from './payment-options.service';

type Period = typeof leasePeriods.$inferSelect;
type Scope = { bookingId: string; propertyId: string; tenantId: string };
type PeriodChange = Extract<LeaseChange, { start: string }>;
type InvoiceNames = Pick<InvoiceHeader, 'guestName' | 'roomName' | 'propertyName'>;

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

function invoiceHeader(bookingId: string, start: string, names: InvoiceNames, version?: number): InvoiceHeader {
  const prefix = bookingId.replaceAll('-', '').slice(0, 12).toUpperCase();
  return {
    guestName: names.guestName, roomName: names.roomName, propertyName: names.propertyName,
    number: `MS-${prefix}-${start.replaceAll('-', '')}-${version ?? 0}`,
    issuedOn: version ? todayIso() : null,
  };
}

function newInvoice(period: Period, names: InvoiceNames, version: number) {
  return {
    invoice: invoiceHeader(period.bookingId, period.start, names, version),
    invoiceLanguage: null, sentAt: null, confirmedAt: null, paidAt: null,
  };
}

function periodValues(
  change: PeriodChange, period: Period, startMeter: number | null, names: InvoiceNames, user: TenantUser,
  options: PaymentOption[],
) {
  if (change.action === 'prices') {
    if (period.total !== null) throw new ConflictException('Kỳ đã lập hóa đơn, không thể đổi đơn giá dự kiến');
    return { ...change.prices, people: change.people };
  }
  if (change.action === 'undoPayment') {
    if (!period.paidAt) throw new ConflictException('Kỳ này chưa thu tiền');
    return { paidAt: null, paymentMethod: null, paymentReference: null, collectedBy: null, collection: null };
  }
  if (period.paidAt) throw new ConflictException('Kỳ này đã thu tiền. Hãy hoàn tác đã thu trước khi sửa.');
  if (change.action !== 'bill' && period.total === null) throw new BadRequestException('Cần lập hóa đơn trước');
  if (change.action === 'sent') {
    if (period.confirmedAt) throw new ConflictException('Khách đã xác nhận hóa đơn này');
    return {
      invoice: period.invoice ?? invoiceHeader(period.bookingId, period.start, names),
      sentAt: new Date(), invoiceLanguage: change.language,
    };
  }
  if (change.action === 'confirm') {
    if (!period.sentAt) throw new BadRequestException('Cần gửi hóa đơn cho khách trước');
    if (period.confirmedAt) throw new ConflictException('Hóa đơn đã được xác nhận');
    return { confirmedAt: new Date() };
  }
  if (change.action === 'payment') {
    if (!period.confirmedAt) throw new BadRequestException('Chỉ thu tiền sau khi khách xác nhận hóa đơn');
    const lines = change.lines.map((line) => {
      if (!line.optionId && line.method !== 'transfer') return line;
      const option = options.find((item) => item.id === line.optionId && item.method === line.method);
      if (!option || (line.method === 'transfer' && !option.account)) {
        throw new BadRequestException('Phương thức hoặc tài khoản nhận không còn dùng được tại tòa này');
      }
      return { ...line, label: option.label, account: option.account };
    });
    const { received, returned, retained, forwarded, error } = collectionAmounts(
      period.total!, period.credit, lines, change.surplus,
    );
    if (error) throw new BadRequestException(error);
    const single = lines.length === 1 ? lines[0] : null;
    return {
      paidAt: new Date(), paymentMethod: single?.method ?? null, paymentReference: single?.reference || null,
      collectedBy: user.fullName, collection: { lines, received, returned, forwarded, retained },
    };
  }
  if (lastBillingDay(period.end) > todayIso()) throw new BadRequestException('Chưa đến ngày lập hóa đơn kỳ này');
  if (startMeter === null) throw new BadRequestException('Vui lòng chốt điện kỳ trước');
  const { total, error } = leaseBill(change.prices, change.people, startMeter, change.endMeter);
  if (error) throw new BadRequestException(error);
  return {
    ...change.prices, people: change.people, startMeter, endMeter: change.endMeter, total,
    ...newInvoice(period, names, change.version),
  };
}

function periodUpdates(
  change: PeriodChange, periods: Period[], initialMeter: number, names: InvoiceNames, user: TenantUser,
  options: PaymentOption[],
) {
  const index = periods.findIndex((item) => item.start === change.start);
  const period = periods[index];
  if (!period) throw new BadRequestException('Không tìm thấy kỳ thu');
  const startMeter = index === 0 ? initialMeter : periods[index - 1]!.endMeter;
  const values: Partial<Period> = periodValues(change, period, startMeter, names, user, options);
  const updates: { period: Period; values: Partial<Period> }[] = [{ period, values }];
  const next = periods[index + 1];
  if (change.action === 'payment' || change.action === 'undoPayment') {
    const before = period.collection?.forwarded ?? 0;
    const credit = values.collection?.forwarded ?? 0;
    if (credit === before) return updates;
    if (!next) throw new BadRequestException('Chưa có kỳ tiếp theo. Hãy gia hạn hoặc trả lại tiền dư.');
    if (next.paidAt) throw new ConflictException('Kỳ tiếp theo đã thu tiền. Hãy hoàn tác khoản thu kỳ đó trước.');
    if (next.credit !== before) throw new ConflictException('Tiền chuyển kỳ sau không khớp. Hãy kiểm tra lại hợp đồng.');
    updates.push({ period: next, values: {
      credit, ...(next.total === null ? {} : newInvoice(next, next.invoice ?? names, change.version)),
    } });
    return updates;
  }
  if (change.action !== 'bill' || !next) return updates;
  const recalculated = nextLeaseBill({ ...next, prices: pricesOf(next) }, change.endMeter);
  if (!recalculated) return updates;
  if (next.paidAt) throw new ConflictException('Kỳ sau đã thu tiền. Hãy hoàn tác đã thu ở kỳ sau trước khi sửa điện.');
  if (recalculated.error) throw new BadRequestException(recalculated.error);
  updates.push({
    period: next,
    values: {
      startMeter: change.endMeter, total: recalculated.total,
      ...newInvoice(next, next.invoice ?? names, change.version),
    },
  });
  return updates;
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
      nextDue: sql<string | null>`min(${leasePeriods.end} - 1) filter (where ${leasePeriods.total} is null)::text`,
      dueCount: sql<number>`count(*) filter (where ${leasePeriods.total} is null and ${leasePeriods.end} <= ${addDays(todayIso(), 1)})::int`,
      pendingCount: sql<number>`count(${leasePeriods.total}) filter (where ${leasePeriods.paidAt} is null and ${leasePeriods.confirmedAt} is null)::int`,
      unpaidCount: sql<number>`count(${leasePeriods.confirmedAt}) filter (where ${leasePeriods.paidAt} is null)::int`,
      unpaidAmount: sql<number>`coalesce(sum(greatest(${leasePeriods.total} - ${leasePeriods.credit}, 0))
        filter (where ${leasePeriods.paidAt} is null and ${leasePeriods.confirmedAt} is not null), 0)::float8`,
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

  async payments(user: TenantUser, query: LeasePaymentsQuery): Promise<LeasePayment[]> {
    const scope = await this.access.resolvePropertyFilter(user, query.propertyId);
    const from = query.month + '-01';
    const rows = await this.db.select({
      bookingId: bookings.id, guestName: bookings.guestName, propertyName: properties.name, roomName: rooms.name,
      invoice: leasePeriods.invoice, start: leasePeriods.start, end: leasePeriods.end, total: leasePeriods.total,
      paidAt: leasePeriods.paidAt, paymentMethod: leasePeriods.paymentMethod,
      credit: leasePeriods.credit, collection: leasePeriods.collection,
      paymentReference: leasePeriods.paymentReference, collectedBy: leasePeriods.collectedBy,
    }).from(leasePeriods)
      .innerJoin(bookings, and(eq(bookings.id, leasePeriods.bookingId), eq(bookings.tenantId, user.tenantId),
        eq(bookings.propertyId, leasePeriods.propertyId), occupying()))
      .innerJoin(rooms, and(eq(rooms.id, bookings.roomId), eq(rooms.tenantId, user.tenantId)))
      .innerJoin(properties, and(eq(properties.id, bookings.propertyId), eq(properties.tenantId, user.tenantId)))
      .where(and(
        eq(leasePeriods.tenantId, user.tenantId), this.access.propertyCondition(leasePeriods.propertyId, scope),
        isNotNull(leasePeriods.paidAt),
        sql`${leasePeriods.paidAt} >= (${from}::timestamp at time zone 'Asia/Ho_Chi_Minh')`,
        sql`${leasePeriods.paidAt} < ((${from}::timestamp + interval '1 month') at time zone 'Asia/Ho_Chi_Minh')`,
      )).orderBy(desc(leasePeriods.paidAt));
    return rows.map((row) => ({
      ...(row.invoice ?? invoiceHeader(row.bookingId, row.start, {
        guestName: row.guestName!, propertyName: row.propertyName, roomName: row.roomName,
      })),
      start: row.start, lastDay: lastBillingDay(row.end), total: row.total!, paidAt: row.paidAt!.toISOString(),
      paymentMethod: row.paymentMethod, paymentReference: row.paymentReference, collectedBy: row.collectedBy,
      credit: row.credit, collection: row.collection,
    }));
  }

  private async load(tx: DbExecutor, user: TenantUser, id: string, filter: string[] | null, write: boolean) {
    const [row] = await tx.select({
      booking: bookings, lease: leases, roomName: rooms.name, propertyName: properties.name,
      active: rooms.isActive, propertyActive: properties.isActive, archived: properties.deletedAt,
    }).from(bookings)
      .innerJoin(leases, leaseJoin)
      .innerJoin(rooms, and(eq(rooms.id, bookings.roomId), eq(rooms.tenantId, user.tenantId)))
      .innerJoin(properties, and(eq(properties.id, bookings.propertyId), eq(properties.tenantId, user.tenantId)))
      .where(and(
        eq(bookings.tenantId, user.tenantId), this.access.propertyCondition(bookings.propertyId, filter),
        eq(bookings.id, id), eq(bookings.kind, 'monthly'), occupying(),
      )).for(write ? 'update' : 'share', { of: write ? [bookings, properties] : bookings });
    if (!row) throw new NotFoundException('Không tìm thấy hợp đồng');
    if (write && row.archived) throw new ConflictException('Tòa đã xóa, chỉ có thể xem lịch sử hợp đồng');
    const periods = await tx.select().from(leasePeriods)
      .where(periodFilter(row.lease)).orderBy(asc(leasePeriods.start));
    return { ...row, periods };
  }

  async detail(user: TenantUser, id: string): Promise<LeaseDetail> {
    const { scope, readOnly } = await this.access.propertyAccess(user);
    const { booking, lease, periods, propertyName, roomName, active, propertyActive, archived } = await this.db.transaction(
      (tx) => this.load(tx, user, id, scope, false),
    );
    const viewOnly = !!archived || readOnly.has(booking.propertyId);
    return {
      id, propertyId: booking.propertyId, roomName, propertyName, version: booking.version, readOnly: viewOnly,
      canExtend: !viewOnly && active && propertyActive, residents: viewOnly ? undefined : booking.residents,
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
        invoice: period.total === null ? null : period.invoice ?? invoiceHeader(id, period.start, {
          guestName: booking.guestName!, roomName, propertyName,
        }),
        invoiceLanguage: period.invoiceLanguage, sentAt: period.sentAt?.toISOString() ?? null,
        confirmedAt: period.confirmedAt?.toISOString() ?? null,
        paymentMethod: period.paymentMethod, paymentReference: period.paymentReference, collectedBy: period.collectedBy,
        credit: period.credit, collection: period.collection,
      })),
    };
  }

  async create(user: TenantUser, input: LeaseInput) {
    const room = await this.access.assertRoom(user, input.roomId, 'write');
    if (!room.isActive) throw new BadRequestException('Phòng đang ngừng hoạt động');
    const { roomId, checkIn, checkOut, contact, prices, initialMeter } = input;
    const { tenantId, propertyId } = room;
    const anchorDay = Number(checkIn.slice(8));
    try {
      return await this.db.transaction(async (tx) => {
        const [booking] = await tx.insert(bookings).values({
          roomId, tenantId, propertyId, checkIn, checkOut, kind: 'monthly', ...bookingContact(contact),
          createdById: user.id, updatedById: user.id, residents: input.residents,
        }).returning();
        const scope = { tenantId, propertyId, bookingId: booking!.id };
        await tx.insert(leases).values({
          ...scope, ...prices, anchorDay, initialMeter, whatsapp: contact.whatsapp, occupants: contact.occupants,
        });
        await tx.insert(leasePeriods).values(schedule(scope, checkIn, checkOut, anchorDay, contact.people, prices));
        await this.bookingsService.rebuildClosures(tx, booking!);
        await this.audit.log(tx, user, {
          action: 'create', entityType: 'booking', entityId: booking!.id, propertyId,
          snapshot: { ...snapshotOf(booking!), lease: snapshotOf(input) },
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
        const { booking, lease, periods, active, propertyActive, propertyName, roomName } = await this.load(tx, user, id, filter, true);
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
        let changes: AuditChanges | null = null;

        switch (change.action) {
          case 'edit': {
            if (lastBilled && change.initialMeter !== lease.initialMeter) {
              throw new BadRequestException('Đã lập hóa đơn, không thể đổi chỉ số điện ban đầu');
            }
            const { contact, initialMeter, prices } = change;
            Object.assign(patch, bookingContact(contact));
            if (change.residents !== undefined) patch.residents = change.residents;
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
            if (!active || !propertyActive) throw new BadRequestException('Tòa hoặc phòng đang tạm dừng');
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
              throw new BadRequestException('Ngày trả sớm phải trong hợp đồng và không được cắt kỳ đã lập hóa đơn');
            }
            if (periods.some((period) => period.start >= end && period.credit > 0)) {
              throw new ConflictException('Còn tiền dư chuyển sang kỳ sắp bỏ. Hãy hoàn tác khoản thu và trả lại tiền dư trước.');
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
            if (lastBilled) throw new ConflictException('Đã lập hóa đơn. Hãy dùng trả phòng sớm.');
            Object.assign(patch, { deletedAt: new Date(), deletedById: user.id, deleteReason: change.reason });
            changes = diffRecords(booking, patch);
            break;
          }
          case 'prices':
          case 'sent':
          case 'confirm':
          case 'payment':
          case 'undoPayment':
          case 'bill': {
            const options = change.action === 'payment' && change.lines.some((line) => line.optionId)
              ? await readPaymentOptions(tx, tenantId, propertyId, true) : [];
            const updates = periodUpdates(change, periods, lease.initialMeter, {
              guestName: booking.guestName!, roomName, propertyName,
            }, user, options);
            for (const { period, values } of updates) {
              await tx.update(leasePeriods).set(values).where(and(periodTarget, eq(leasePeriods.start, period.start)));
              const diff = diffRecords(period, values);
              if (updates.length === 1) changes = diff;
              else {
                changes ??= {};
                for (const [field, pair] of Object.entries(diff ?? {})) {
                  changes[`periods.${period.start}.${field}`] = pair;
                }
              }
            }
            break;
          }
        }
        const [after] = await tx.update(bookings).set(patch).where(and(
          eq(bookings.id, id), eq(bookings.tenantId, tenantId), eq(bookings.propertyId, propertyId), occupying(),
        )).returning();
        if (patch.checkOut) await this.bookingsService.rebuildClosures(tx, after!);
        await this.audit.log(tx, user, {
          action: change.action === 'cancel' ? 'delete' : 'update',
          entityType: 'booking', entityId: id, propertyId, changes, snapshot: snapshotOf(change),
        });
        return { id };
      });
    } catch (error) {
      rethrowPgError(error);
    }
  }
}
