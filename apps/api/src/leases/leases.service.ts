import {
  and, asc, bookings, desc, eq, getTableColumns, gte, isNotNull, isNull, leasePeriods, leases, properties, rooms, sql,
  type AuditChanges, type Database, type DbExecutor,
} from '@mestay/db';
import {
  availableCredit, checkoutMove, collectionAmounts, diffDays, EARLIER_RECEIPTS_ERROR, installmentTotal, paymentHistory, lastBillingDay, leaseBill, leaseDueDate, leaseSchedule, nextLeaseBill, periodPrices, todayIso,
  type CheckoutFees, type Installment, type LeaseDates, type PaymentLine, type PaymentOption,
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
import { linkDocuments, residentsForUpdate, retireBookingImages, visibleResidents, withoutDocuments } from '../images/links';
import { ImageCleanup } from '../images/image-cleanup.service';
import { installmentsSum, periodDueDate as due, periodPaidAt, unsettledPeriod } from './lease-period.sql';
import { readPaymentOptions } from './payment-options.service';

type Period = typeof leasePeriods.$inferSelect;
const hasReceipts = (period: Period) => !!period.paidAt || !!period.installments?.length;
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
type StoredPrices = Required<LeasePrices>;
const pricesOf = ({
  rent, waterRate, waterPerPerson, waterMetered, electricityRate, serviceFee, otherFees, discount,
}: StoredPrices): StoredPrices => ({ rent, waterRate, waterPerPerson, waterMetered, electricityRate, serviceFee, otherFees, discount });

/** Ứng dụng cũ không gửi nước theo đồng hồ và khoản phí khác: giữ giá trị đang lưu. */
function fillPrices(input: LeasePrices, current: Pick<StoredPrices, 'waterMetered' | 'otherFees'>): StoredPrices {
  const waterMetered = input.waterMetered ?? current.waterMetered;
  return {
    ...input, waterMetered, waterPerPerson: waterMetered ? false : input.waterPerPerson,
    otherFees: input.otherFees ?? current.otherFees,
  };
}

/** Đơn giá của kỳ như trên hóa đơn: kỳ chưa lập đã chia theo ngày, kỳ đã lập giữ số đã chốt. */
const billedPrices = (period: Period) => period.total === null
  ? periodPrices(pricesOf(period), { ...period, rentPeriod: rentDates(period) })
  : pricesOf(period);

function bookingContact(contact: LeaseContact) {
  return {
    guestName: contact.guestName, guestPhone: contact.guestPhone, adults: contact.people, notes: contact.notes,
  };
}

const rentDates = (period: Pick<Period, 'rentStart' | 'rentEnd' | 'rentFullEnd'>): LeaseDates | null =>
  period.rentStart ? { start: period.rentStart, end: period.rentEnd!, fullEnd: period.rentFullEnd! } : null;

const rentFields = (dates: LeaseDates | undefined, prices: LeasePrices) => ({
  rentStart: dates?.start ?? null, rentEnd: dates?.end ?? null, rentFullEnd: dates?.fullEnd ?? null,
  rent: dates ? prices.rent : 0, discount: dates ? prices.discount : 0,
});

function schedule(scope: Scope, dates: LeaseDates[], people: number, prices: StoredPrices, advance: boolean, deposit?: number) {
  const rows = dates.map((period, index) => ({
    ...scope, ...period, ...prices, people, opening: false, depositCharge: 0,
    ...rentFields(advance ? dates[index + 1] : period, prices),
  }));
  if (deposit !== undefined) {
    rows.unshift({
      ...scope, ...dates[0]!, ...prices, people, ...rentFields(dates[0], prices),
      opening: true, depositCharge: deposit, waterRate: 0, serviceFee: 0, electricityRate: 0,
      waterMetered: false, otherFees: [],
    });
  }
  return rows;
}

const DAILY_FEES: CheckoutFees = { water: 'daily', service: 'daily' };
// Kỳ quay về chưa lập hóa đơn. Giữ đơn giá, số người, tiền dư kỳ trước và các khoản trả trước.
const UNBILLED = {
  startMeter: null, endMeter: null, startWater: null, endWater: null, total: null, depositUsed: 0, extras: null,
  invoice: null, invoiceLanguage: null, sentAt: null, confirmedAt: null,
} as const;

/** Ngày mốc tạo ra kỳ. Hai tháng liền nhau luôn có một tháng 31 ngày, ở đó ngày đầu hoặc ngày cuối kỳ bằng mốc. */
const periodAnchor = (period: Pick<Period, 'start' | 'fullEnd'>) =>
  Math.max(Number(period.start.slice(8)), Number(period.fullEnd.slice(8)));

/**
 * Hóa đơn kỳ lẻ lưu đơn giá đã chia theo ngày. Khi hủy hóa đơn, các mục đó lấy lại đơn giá tháng của hợp đồng,
 * nếu không lần lập sau sẽ chia thêm lần nữa. Mục không chia (kỳ đủ tháng, điện, nước theo đồng hồ) giữ nguyên.
 */
function monthlyPrices(period: Period, monthly: StoredPrices): Partial<StoredPrices> {
  const rent = rentDates(period);
  const split = (key: keyof CheckoutFees) => !period.opening
    && (period.fees ? period.fees[key] === 'daily' : period.end !== period.fullEnd);
  return {
    ...(rent && rent.end !== rent.fullEnd ? { rent: monthly.rent, discount: monthly.discount } : {}),
    ...(!period.waterMetered && split('water') ? {
      waterRate: monthly.waterRate, waterPerPerson: monthly.waterPerPerson, waterMetered: monthly.waterMetered,
    } : {}),
    ...(split('service') ? { serviceFee: monthly.serviceFee, otherFees: monthly.otherFees } : {}),
  };
}

function heldDeposit(periods: Period[], externalDeposit = 0) {
  return periods.reduce((balance, period) => period.paidAt
    ? balance + (period.depositCharge ?? 0) - (period.depositUsed ?? 0) : balance, externalDeposit);
}

function periodTargetKey(period: Period) {
  return and(eq(leasePeriods.start, period.start), eq(leasePeriods.opening, !!period.opening));
}

function previousMeter(periods: Period[], index: number, initialMeter: number) {
  const previous = periods[index - 1];
  if (!previous) return initialMeter;
  if (!previous.opening) return previous.endMeter;
  return index === 1 ? initialMeter : periods[index - 2]!.endMeter;
}

/** Số nước đầu kỳ: số cuối của kỳ gần nhất có chỉ số nước, nếu chưa có thì số lúc bàn giao. */
function previousWater(periods: Period[], index: number, initialWater: number) {
  for (let earlier = index - 1; earlier >= 0; earlier--) {
    const end = periods[earlier]!.endWater;
    if (end !== null) return end;
  }
  return initialWater;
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
  const invoice = invoiceHeader(period.bookingId, period.start, names, version);
  if (period.opening) invoice.number += '-R';
  return {
    invoice,
    invoiceLanguage: null, sentAt: null, confirmedAt: null, paidAt: null,
  };
}

function extendClosingPeriod(
  last: Period, first: LeaseDates, prices: StoredPrices, names: InvoiceNames, version: number,
) {
  if (last.installments?.length) {
    throw new ConflictException('Hãy hoàn tác các lần thu một phần trên hóa đơn trả phòng trước khi gia hạn.');
  }
  if (last.total === null) return rentFields(first, prices);

  // Điện, nước và dịch vụ đã chốt theo kỳ cũ. Chỉ chia tiền phòng và giảm giá theo kỳ mới.
  const rent = rentFields(first, periodPrices(prices, first));
  const { total, error } = leaseBill({ ...pricesOf(last), ...rent }, last.people, last.startMeter!, last.endMeter!, {
    startWater: last.startWater, endWater: last.endWater,
  });
  if (error) throw new BadRequestException(error);
  return {
    ...rent, total, depositUsed: 0, extras: null,
    ...newInvoice(last, last.invoice ?? names, version),
  };
}

function recordPeriodChanges(changes: AuditChanges, period: Period, values: Partial<Period>) {
  for (const [field, pair] of Object.entries(diffRecords(period, values) ?? {})) {
    changes[`periods.${period.start}.${period.opening ? 'opening.' : ''}${field}`] = pair;
  }
}

interface CheckoutMoveInput {
  tx: DbExecutor;
  scope: Scope;
  periods: Period[];
  lease: typeof leases.$inferSelect;
  checkIn: string;
  checkOut: string;
  end: string;
  /** Đơn giá tháng cho kỳ thêm mới và cho các mục chia theo ngày của hóa đơn bị hủy. */
  prices: StoredPrices;
  people: number;
  fees?: CheckoutFees;
  names: InvoiceNames;
  version: number;
  /** Sửa hợp đồng được thêm kỳ sau kỳ cuối. Trả phòng sớm chỉ dời trong kỳ cuối. */
  extend: boolean;
  active: boolean;
}

/**
 * Dời ngày trả, giữ nguyên các kỳ trước ngày mới kể cả đã lập hóa đơn và đã thu.
 * Rút ngắn: bỏ các kỳ từ ngày mới, cắt kỳ chứa ngày mới. Nối dài: kéo kỳ cuối đã trả sớm về ngày mới
 * hoặc hết kỳ rồi thêm kỳ theo mốc cũ. Kỳ đã lập hóa đơn chưa thu bị đổi thì hủy hóa đơn để lập lại.
 */
async function moveCheckOut(input: CheckoutMoveInput) {
  const { tx, scope, periods, lease, end, prices, fees } = input;
  const plan = checkoutMove(periods, { checkIn: input.checkIn, checkOut: input.checkOut, advanceFrom: lease.advanceFrom },
    end, input.extend);
  if (plan.error !== null) throw plan.conflict ? new ConflictException(plan.error) : new BadRequestException(plan.error);
  const target = periodFilter(scope);
  const removed: Period[] = [];
  const values: Partial<Period> = {};
  const voidBill = (period: Period) => {
    if (period.total === null) return;
    Object.assign(values, UNBILLED, monthlyPrices(period, prices));
    removed.push(period);
  };
  let last: Period;
  let anchorDay: number;
  let added: ReturnType<typeof schedule> = [];
  if (end < input.checkOut) {
    last = periods.find((period) => !period.opening && period.start < end && period.end >= end)!;
    removed.push(...periods.filter((period) => period.start >= end && period.total !== null));
    await tx.delete(leasePeriods).where(and(target, gte(leasePeriods.start, end)));
    if (last.end > end) Object.assign(values, { end, fees: fees ?? last.fees ?? DAILY_FEES });
    // Thu trước: kỳ trả phòng không thu tiền phòng của khoảng sau ngày trả.
    if (last.rentStart !== null && last.rentStart >= end) Object.assign(values, rentFields(undefined, last));
    if (Object.keys(values).length) voidBill(last);
    anchorDay = end === last.fullEnd ? periodAnchor(last) : Number(end.slice(8));
  } else {
    if (!input.active) throw new BadRequestException('Tòa hoặc phòng đang tạm dừng');
    last = periods.at(-1)!;
    const { lastEnd } = plan;
    if (lastEnd > last.end) {
      Object.assign(values, { end: lastEnd, fees: lastEnd < last.fullEnd ? fees ?? last.fees ?? DAILY_FEES : null });
      // Thu cuối kỳ: tiền phòng phủ ít nhất tới ngày trả mới. Rút ngắn trước đó giữ nguyên tiền phòng.
      if (last.rentStart === last.start && last.rentEnd! < lastEnd) values.rentEnd = lastEnd;
      voidBill(last);
    }
    anchorDay = lastEnd === last.fullEnd ? periodAnchor(last) : Number(lastEnd.slice(8));
    if (plan.extended) {
      const dates = leaseSchedule(lastEnd, end, anchorDay);
      const closing = { ...last, ...values };
      if (lease.advanceFrom && !closing.paidAt) {
        Object.assign(values, extendClosingPeriod(closing, dates[0]!, prices, input.names, input.version));
      }
      added = schedule(scope, dates, input.people, prices, !!lease.advanceFrom,
        lease.advanceFrom && closing.paidAt ? prices.rent : undefined);
    }
  }
  const changes: AuditChanges = {};
  if (Object.keys(values).length) {
    await tx.update(leasePeriods).set(values).where(and(target, periodTargetKey(last)));
    recordPeriodChanges(changes, last, values);
  }
  if (added.length) await tx.insert(leasePeriods).values(added);
  return { anchorDay, changes, removed };
}

function periodValues(
  change: PeriodChange, period: Period, startMeter: number | null, startWater: number, names: InvoiceNames, user: TenantUser,
  options: PaymentOption[], depositHeld: number, final: boolean,
) {
  if (change.action === 'bill' || change.action === 'prices') {
    const { rent, discount, waterRate, serviceFee, electricityRate, otherFees = [] } = change.prices;
    if (period.rentStart === null && (rent || discount)) throw new BadRequestException('Kỳ trả phòng không thu thêm tiền phòng');
    if (period.opening && (waterRate || serviceFee || electricityRate || otherFees.some((fee) => fee.amount) || discount > rent)) {
      throw new BadRequestException('Hóa đơn nhận phòng chỉ gồm tiền phòng sau giảm giá và tiền cọc');
    }
  }
  if (change.action === 'prices') {
    if (period.total !== null) throw new ConflictException('Kỳ đã lập hóa đơn, không thể đổi đơn giá dự kiến');
    return { ...fillPrices(change.prices, pricesOf(period)), people: change.people };
  }
  if (change.action === 'undoPayment') {
    if (!period.paidAt) {
      const last = period.installments?.at(-1);
      if (!last) throw new ConflictException('Kỳ này chưa thu tiền');
      return {
        installments: period.installments.slice(0, -1),
        ...(last.advance && period.total !== null ? newInvoice(period, names, change.version) : {}),
      };
    }
    return { paidAt: null, paymentMethod: null, paymentReference: null, collectedBy: null, collection: null };
  }
  if (period.paidAt) throw new ConflictException('Kỳ này đã thu tiền. Hãy hoàn tác đã thu trước khi sửa.');
  if (change.action === 'bill' && period.installments?.some((item) => !item.advance)) {
    throw new ConflictException('Hãy hoàn tác các lần thu sau khi chốt trước khi sửa hóa đơn');
  }
  if (change.action !== 'bill' && change.action !== 'installment' && period.total === null) throw new BadRequestException('Cần lập hóa đơn trước');
  if (change.action === 'unbill') {
    if (period.installments?.some((item) => !item.advance)) {
      throw new ConflictException('Hãy hoàn tác các lần thu sau khi lập hóa đơn trước khi xóa');
    }
    return { ...UNBILLED };
  }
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
  if (change.action === 'payment' || change.action === 'installment') {
    if (period.total !== null && !period.confirmedAt) throw new BadRequestException('Chỉ thu tiền sau khi khách xác nhận hóa đơn');
    const now = new Date();
    const previous = period.installments?.at(-1);
    const earliest = previous && new Date(previous.paidAt);
    function paymentTime(iso?: string) {
      // Ứng dụng cũ gửi thời điểm chung. Hoàn tiền và tất toán không thu thêm cũng dùng mốc này.
      const time = iso ? new Date(iso) : now;
      if (!Number.isFinite(time.getTime()) || time > now || (earliest && time < earliest)) {
        throw new BadRequestException('Thời gian thu phải từ lần thu gần nhất đến hiện tại');
      }
      return time.toISOString();
    }
    const advance = period.total === null;
    const receipts = change.lines.map(({ paidAt, ...input }): Installment => {
      let line: PaymentLine = input;
      if (input.optionId || input.method === 'transfer') {
        const option = options.find((item) => item.id === input.optionId && item.method === input.method);
        if (!option || (input.method === 'transfer' && !option.account)) {
          throw new BadRequestException('Phương thức hoặc tài khoản nhận không còn dùng được tại tòa này');
        }
        line = { ...input, label: option.label, account: option.account };
      }
      return {
        paidAt: paymentTime(paidAt ?? change.paidAt), lines: [line], received: line.amount,
        collectedBy: user.fullName, advance,
      };
    }).sort((a, b) => a.paidAt.localeCompare(b.paidAt));
    const existing = period.installments ?? [];
    const prior = installmentTotal(period);
    const credit = availableCredit(period) + prior;
    if (change.action === 'installment') {
      if (advance && (!period.rentStart || period.opening || leaseDueDate(period) <= todayIso())) {
        throw new BadRequestException('Chỉ thu trước tiền phòng của kỳ sắp tới. Kỳ đã đến hạn cần lập hóa đơn.');
      }
      const prices = periodPrices(pricesOf(period), { ...period, rentPeriod: rentDates(period) });
      const limit = (period.total ?? prices.rent - prices.discount) - credit;
      const received = installmentTotal({ installments: receipts });
      if (!Number.isSafeInteger(received) || received <= 0 || received > limit || (!advance && received === limit)) {
        throw new BadRequestException(advance ? 'Vượt tiền phòng còn lại của kỳ này' : 'Kiểm tra lại số còn thiếu để tất toán');
      }
      return { installments: [...existing, ...receipts] };
    }
    const refundDue = final && credit > period.total!;
    if (refundDue !== !!change.refund || (refundDue && change.surplus && change.surplus !== 'return')) {
      throw new BadRequestException('Kiểm tra số tiền và phương thức hoàn lại cho khách');
    }
    const lines = receipts.flatMap((item) => item.lines);
    const { received, returned, retained, forwarded, waived, error } = collectionAmounts(
      period.total!, credit, lines, refundDue ? 'return' : change.surplus,
      { acceptShortfall: change.acceptShortfall, prior, depositCharge: period.depositCharge },
    );
    if (error) throw new BadRequestException(error);
    if (change.acceptShortfall && !waived) throw new BadRequestException('Không có tiền lẻ cần bỏ qua.');
    // Các giao dịch trước lần tất toán lưu như thu một phần nên phải còn thiếu tiền.
    // Nếu không, lần tất toán chỉ còn tiền thừa và lịch sử ghi số âm.
    const earlier = installmentTotal({ installments: receipts.slice(0, -1) });
    if (earlier && earlier + credit >= period.total!) throw new BadRequestException(EARLIER_RECEIPTS_ERROR);
    // Chỉ giao dịch cuối tất toán. Các khoản trước có thể đối soát và hoàn tác riêng.
    const paidAt = new Date(receipts.at(-1)?.paidAt ?? paymentTime(change.paidAt));
    const allLines = [...existing.flatMap((item) => item.lines), ...lines];
    const single = allLines.length === 1 ? allLines[0] : null;
    return {
      ...(receipts.length > 1 ? { installments: [...existing, ...receipts.slice(0, -1)] } : {}),
      paidAt, paymentMethod: single?.method ?? null, paymentReference: single?.reference || null,
      collectedBy: user.fullName, collection: { lines: allLines, received: received + prior, returned, forwarded, retained,
        ...(waived ? { waived } : {}),
        ...(change.refund ? { refund: change.refund } : {}) },
    };
  }
  if (!period.opening && leaseDueDate(period) > todayIso()) throw new BadRequestException('Chưa đến ngày lập hóa đơn kỳ này');
  if (startMeter === null) throw new BadRequestException('Vui lòng chốt điện kỳ trước');
  if (period.opening && change.endMeter !== startMeter) throw new BadRequestException('Chỉ số bàn giao không được thay đổi khi thu cọc');
  if (change.extras && !final) throw new BadRequestException('Phụ phí chỉ áp dụng khi trả phòng');
  const prices = fillPrices(change.prices, billedPrices(period));
  const metered = prices.waterMetered && !period.opening;
  if (metered && change.endWater === undefined) throw new BadRequestException('Nhập chỉ số nước cuối kỳ');
  const water = metered ? { startWater, endWater: change.endWater! } : { startWater: null, endWater: null };
  const { total, error } = leaseBill(prices, change.people, startMeter, change.endMeter, {
    depositCharge: period.depositCharge, extras: change.extras, ...water,
  });
  if (error) throw new BadRequestException(error);
  return {
    ...prices, people: change.people, startMeter, endMeter: change.endMeter, ...water, total,
    depositUsed: final ? depositHeld : 0, extras: change.extras ?? null,
    ...newInvoice(period, names, change.version),
  };
}

function periodUpdates(
  change: PeriodChange, periods: Period[],
  lease: Pick<typeof leases.$inferSelect, 'initialMeter' | 'initialWater' | 'externalDeposit'> & StoredPrices,
  names: InvoiceNames, user: TenantUser, options: PaymentOption[],
) {
  const index = periods.findIndex((item) => item.start === change.start && !!item.opening === !!change.opening);
  const period = periods[index];
  if (!period) throw new BadRequestException('Không tìm thấy kỳ thu');
  const startMeter = previousMeter(periods, index, lease.initialMeter);
  const startWater = previousWater(periods, index, lease.initialWater);
  // Kỳ sau lấy chỉ số cuối của kỳ này làm điện đầu kỳ, nên chỉ xóa được hóa đơn đã lập gần nhất.
  if (change.action === 'unbill') {
    if (period.opening) throw new BadRequestException('Không xóa hóa đơn nhận phòng. Hãy dùng Sửa hóa đơn.');
    if (periods.slice(index + 1).some((item) => item.total !== null)) {
      throw new ConflictException('Chỉ xóa được hóa đơn kỳ gần nhất. Hãy xóa hóa đơn các kỳ sau trước.');
    }
  }
  const final = period.rentStart === null && !period.opening && index === periods.length - 1;
  if (final && (change.action === 'bill' || change.action === 'payment' || change.action === 'installment') &&
      periods.slice(0, index).some((earlier) => !earlier.paidAt && (earlier.opening || change.action !== 'bill'))) {
    throw new ConflictException('Hãy thu xong các hóa đơn trước khi quyết toán cọc');
  }
  if (change.action === 'undoPayment' && period.opening && periods.slice(index + 1).some((item) => item.depositUsed && hasReceipts(item))) {
    throw new ConflictException('Hãy hoàn tác quyết toán cọc trước khi hoàn tác thu cọc');
  }
  const deposit = heldDeposit(periods.slice(0, index), lease.externalDeposit);
  if (final && (change.action === 'payment' || change.action === 'installment') && period.depositUsed !== deposit) {
    throw new ConflictException('Số cọc đã thay đổi. Hãy lập lại hóa đơn trả phòng.');
  }
  const values: Partial<Period> = periodValues(change, period, startMeter, startWater, names, user, options, deposit, final);
  if (change.action === 'unbill') Object.assign(values, monthlyPrices(period, pricesOf(lease)));
  const updates: { period: Period; values: Partial<Period> }[] = [{ period, values }];
  const next = periods[index + 1];
  if (change.action === 'payment' || change.action === 'undoPayment') {
    const before = period.collection?.forwarded ?? 0;
    const credit = values.collection?.forwarded ?? 0;
    if (credit === before) return updates;
    if (!next) throw new BadRequestException('Chưa có kỳ tiếp theo. Hãy gia hạn hoặc trả lại tiền dư.');
    if (hasReceipts(next)) throw new ConflictException('Kỳ tiếp theo đã thu tiền. Hãy hoàn tác khoản thu kỳ đó trước.');
    if (next.credit !== before) throw new ConflictException('Tiền chuyển kỳ sau không khớp. Hãy kiểm tra lại hợp đồng.');
    updates.push({ period: next, values: {
      credit, ...(next.total === null ? {} : newInvoice(next, next.invoice ?? names, change.version)),
    } });
    return updates;
  }
  if (change.action !== 'bill' || period.opening || !next) return updates;
  const endWater = values.endWater ?? null;
  if (next.opening && (period.endMeter !== change.endMeter || period.endWater !== endWater)) {
    throw new ConflictException('Không thể đổi chỉ số đã bàn giao khi gia hạn sau quyết toán');
  }
  // Số nước đầu các kỳ sau: số cuối kỳ này, hoặc số trước đó nếu kỳ này không tính theo đồng hồ.
  // Chỉ tính lại được kỳ liền sau, như tiền điện.
  const waterStart = endWater ?? startWater;
  const laterWater = periods.slice(index + 1).find((item) => item.startWater !== null);
  if (laterWater && laterWater !== next && laterWater.startWater !== waterStart) {
    throw new ConflictException('Chỉ số nước kỳ này đã dùng cho hóa đơn kỳ sau. Hãy xóa hóa đơn các kỳ sau trước.');
  }
  const recalculated = nextLeaseBill({ ...next, prices: pricesOf(next) }, change.endMeter,
    next.startWater !== null ? waterStart : null);
  if (!recalculated) return updates;
  if (hasReceipts(next)) throw new ConflictException('Kỳ sau đã thu tiền. Hãy hoàn tác đã thu ở kỳ sau trước khi sửa chỉ số.');
  if (recalculated.error) throw new BadRequestException(recalculated.error);
  updates.push({
    period: next,
    values: {
      startMeter: change.endMeter, startWater: recalculated.startWater, total: recalculated.total,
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
    private readonly cleanup: ImageCleanup,
  ) {}

  async list(user: TenantUser): Promise<LeaseSummary[]> {
    const scope = await this.access.propertyScope(user);
    return this.db.select({
      id: bookings.id, propertyId: bookings.propertyId, propertyName: properties.name,
      roomId: bookings.roomId, roomName: rooms.name,
      guestName: sql<string>`coalesce(${bookings.guestName}, '')`,
      guestPhone: sql<string>`coalesce(${bookings.guestPhone}, '')`,
      checkIn: bookings.checkIn, checkOut: bookings.checkOut, rent: leases.rent,
      firstUnsettled: sql<string | null>`min(${due}) filter (where ${unsettledPeriod})::text`,
      nextDue: sql<string | null>`min(${due}) filter (where ${leasePeriods.total} is null)::text`,
      dueCount: sql<number>`count(*) filter (where ${leasePeriods.total} is null and ${due} <= ${todayIso()})::int`,
      pendingCount: sql<number>`count(${leasePeriods.total}) filter (where ${leasePeriods.paidAt} is null and ${leasePeriods.confirmedAt} is null)::int`,
      unpaidCount: sql<number>`count(${leasePeriods.confirmedAt}) filter (where ${leasePeriods.paidAt} is null)::int`,
      unpaidAmount: sql<number>`coalesce(sum(greatest(${leasePeriods.total} - ${leasePeriods.credit} - ${leasePeriods.depositUsed} - ${installmentsSum}, 0))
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
    const rows = await this.db.select({
      bookingId: bookings.id, guestName: bookings.guestName, propertyName: properties.name, roomName: rooms.name,
      invoice: leasePeriods.invoice, start: leasePeriods.start, end: leasePeriods.end, total: leasePeriods.total,
      opening: leasePeriods.opening, rentStart: leasePeriods.rentStart, rentEnd: leasePeriods.rentEnd,
      rentFullEnd: leasePeriods.rentFullEnd, depositCharge: leasePeriods.depositCharge, depositUsed: leasePeriods.depositUsed,
      paidAt: periodPaidAt, paymentMethod: leasePeriods.paymentMethod,
      credit: leasePeriods.credit, collection: leasePeriods.collection, installments: leasePeriods.installments,
      paymentReference: leasePeriods.paymentReference, collectedBy: leasePeriods.collectedBy,
    }).from(leasePeriods)
      .innerJoin(bookings, and(eq(bookings.id, leasePeriods.bookingId), eq(bookings.tenantId, user.tenantId),
        eq(bookings.propertyId, leasePeriods.propertyId), occupying()))
      .innerJoin(rooms, and(eq(rooms.id, bookings.roomId), eq(rooms.tenantId, user.tenantId)))
      .innerJoin(properties, and(eq(properties.id, bookings.propertyId), eq(properties.tenantId, user.tenantId)))
      .where(and(
        eq(leasePeriods.tenantId, user.tenantId), this.access.propertyCondition(leasePeriods.propertyId, scope),
        sql`(to_char(${leasePeriods.paidAt} at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM') = ${query.month}
          or exists (select 1 from jsonb_array_elements(${leasePeriods.installments}) receipt
            where to_char((receipt->>'paidAt')::timestamptz at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM') = ${query.month}))`,
      ));
    return rows.flatMap((row) => paymentHistory({ ...row, paidAt: row.paidAt?.toISOString() ?? null })
      .filter((entry) => todayIso(undefined, new Date(entry.paidAt)).startsWith(query.month))
      .map((entry) => ({
      ...(row.invoice ?? invoiceHeader(row.bookingId, row.start, {
        guestName: row.guestName!, propertyName: row.propertyName, roomName: row.roomName,
      })),
      start: row.start, lastDay: lastBillingDay(row.end), opening: row.opening, rentPeriod: rentDates(row),
      depositCharge: entry.stage === 'final' ? row.depositCharge : 0,
      depositUsed: entry.stage === 'final' ? row.depositUsed : 0, ...entry,
    }))).sort((a, b) => b.paidAt.localeCompare(a.paidAt));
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
    const periods = await tx.select({ ...getTableColumns(leasePeriods), paidAt: periodPaidAt }).from(leasePeriods)
      .where(periodFilter(row.lease)).orderBy(asc(leasePeriods.start), desc(leasePeriods.opening));
    return { ...row, periods };
  }

  async detail(user: TenantUser, id: string): Promise<LeaseDetail> {
    const { scope, readOnly } = await this.access.propertyAccess(user);
    const { booking, lease, periods, propertyName, roomName, active, propertyActive, archived } = await this.db.transaction(
      (tx) => this.load(tx, user, id, scope, false),
    );
    const viewOnly = !!archived || readOnly.has(booking.propertyId);
    const depositHeld = heldDeposit(periods, lease.externalDeposit);
    return {
      id, propertyId: booking.propertyId, roomName, propertyName, version: booking.version, readOnly: viewOnly,
      canExtend: !viewOnly && active && propertyActive,
      residents: viewOnly ? undefined : visibleResidents(booking.residents, booking.checkOut),
      roomId: booking.roomId, checkIn: booking.checkIn, checkOut: booking.checkOut,
      advanceFrom: lease.advanceFrom, depositHeld,
      contact: {
        guestName: booking.guestName!, guestPhone: booking.guestPhone!, people: booking.adults,
        whatsapp: lease.whatsapp, notes: booking.notes ?? '', occupants: lease.occupants,
      },
      prices: pricesOf(lease), initialMeter: lease.initialMeter, initialWater: lease.initialWater,
      anchorDay: nextAnchor(periods, lease.anchorDay),
      periods: periods.map((period, index) => ({
        start: period.start, end: period.end, fullEnd: period.fullEnd, people: period.people,
        opening: period.opening, rentPeriod: rentDates(period), fees: period.fees, extras: period.extras,
        depositCharge: period.depositCharge,
        depositUsed: period.total === null && period.rentStart === null ? depositHeld : period.depositUsed,
        prices: billedPrices(period),
        monthlyPrices: period.total === null ? pricesOf(period) : null,
        startMeter: previousMeter(periods, index, lease.initialMeter),
        endMeter: period.endMeter,
        // Kỳ chưa lập: số nước đầu kỳ dự kiến, để chốt khi kỳ tính nước theo đồng hồ.
        startWater: period.opening ? null : period.total === null ? previousWater(periods, index, lease.initialWater) : period.startWater,
        endWater: period.endWater,
        total: period.total, paidAt: period.paidAt?.toISOString() ?? null,
        invoice: period.total === null ? null : period.invoice ?? invoiceHeader(id, period.start, {
          guestName: booking.guestName!, roomName, propertyName,
        }),
        invoiceLanguage: period.invoiceLanguage, sentAt: period.sentAt?.toISOString() ?? null,
        confirmedAt: period.confirmedAt?.toISOString() ?? null,
        paymentMethod: period.paymentMethod, paymentReference: period.paymentReference, collectedBy: period.collectedBy,
        credit: period.credit, collection: period.collection, installments: period.installments,
      })),
    };
  }

  async create(user: TenantUser, input: LeaseInput) {
    const room = await this.access.assertRoom(user, input.roomId, 'write');
    if (!room.isActive) throw new BadRequestException('Phòng đang ngừng hoạt động');
    const { roomId, checkIn, checkOut, contact, initialMeter } = input;
    const prices = fillPrices(input.prices, { waterMetered: false, otherFees: [] });
    const { tenantId, propertyId } = room;
    const anchorDay = Number(checkIn.slice(8));
    try {
      return await this.db.transaction(async (tx) => {
        const [booking] = await tx.insert(bookings).values({
          roomId, tenantId, propertyId, checkIn, checkOut, kind: 'monthly', ...bookingContact(contact),
          createdById: user.id, updatedById: user.id, residents: input.residents,
        }).returning();
        const scope = { tenantId, propertyId, bookingId: booking!.id };
        await linkDocuments(tx, user, booking!);
        await tx.insert(leases).values({
          ...scope, ...prices, advanceFrom: checkIn, anchorDay, initialMeter, initialWater: input.initialWater ?? 0,
          whatsapp: contact.whatsapp, occupants: contact.occupants,
        });
        await tx.insert(leasePeriods).values(schedule(scope, leaseSchedule(checkIn, checkOut, anchorDay),
          contact.people, prices, true, input.deposit ?? prices.rent));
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
    let removed = 0;
    try {
      const result = await this.db.transaction(async (tx) => {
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
        const names = { guestName: booking.guestName!, roomName, propertyName };
        let changes: AuditChanges | null = null;
        let removedPeriods: Period[] = [];

        switch (change.action) {
          case 'residents': {
            patch.residents = change.residents;
            changes = diffRecords(booking, patch);
            break;
          }
          case 'advance': {
            if (lease.advanceFrom) throw new ConflictException('Hợp đồng này đã thu phòng trước');
            const future = periods.filter((period) => period.start >= change.from);
            if (future[0]?.start !== change.from || future.some((period) => period.total !== null || hasReceipts(period))) {
              throw new ConflictException('Chọn kỳ chưa lập hóa đơn đã nhận tiền phòng bên ngoài');
            }
            // Chuyển từ cuối về đầu để mỗi khoảng thuê chỉ xuất hiện trên một hóa đơn.
            for (let index = future.length - 1; index >= 0; index--) {
              const current = future[index]!;
              const next = future[index + 1];
              await tx.update(leasePeriods).set(rentFields(next, next ?? current))
                .where(and(periodTarget, periodTargetKey(current)));
            }
            await tx.update(leases).set({ advanceFrom: change.from, externalDeposit: change.deposit }).where(target);
            changes = { advanceFrom: [null, change.from], externalDeposit: [0, change.deposit] };
            break;
          }
          case 'edit': {
            const { contact, initialMeter } = change;
            const prices = fillPrices(change.prices, pricesOf(lease));
            const initialWater = change.initialWater ?? lease.initialWater;
            const checkIn = change.checkIn ?? booking.checkIn;
            const checkOut = change.checkOut ?? booking.checkOut;
            // Đổi ngày bắt đầu là sửa ngày nhập nhầm: lập lại mọi kỳ. Chỉ đổi ngày trả thì giữ các kỳ trước ngày mới.
            const moved = checkIn !== booking.checkIn;
            const endMoved = !moved && checkOut !== booking.checkOut;
            if (!moved && lastBilled && initialMeter !== lease.initialMeter) {
              throw new BadRequestException('Đã lập hóa đơn, không thể đổi chỉ số điện ban đầu');
            }
            // Chưa có hóa đơn tính nước theo đồng hồ thì vẫn sửa được, ví dụ khi đổi sang đồng hồ giữa hợp đồng.
            if (!moved && initialWater !== lease.initialWater && periods.some((period) => period.startWater !== null)) {
              throw new BadRequestException('Đã lập hóa đơn tính nước theo đồng hồ, không thể đổi chỉ số nước ban đầu');
            }
            Object.assign(patch, bookingContact(contact));
            if (change.residents !== undefined) patch.residents = change.residents;
            const fields: Partial<typeof leases.$inferInsert> = {
              ...prices, initialMeter, initialWater, whatsapp: contact.whatsapp, occupants: contact.occupants,
            };
            if (moved && periods.some((period) => period.installments?.length)) {
              throw new ConflictException('Hãy hoàn tác các lần thu từng phần trước khi lập lại lịch thuê');
            }
            if (moved) {
              // Sửa ngày nhập nhầm: bỏ mọi kỳ (kể cả đã lập hóa đơn, đã thu) và lập lại từ ngày mới.
              // Nhật ký giữ bản chụp các kỳ bị bỏ. Hợp đồng thu trước từ ngày đầu giữ cách thu và số cọc;
              // hợp đồng cũ (thu cuối kỳ hoặc đã ghi nhận thu bên ngoài) về thu cuối kỳ, cần ghi nhận lại.
              if (!active || !propertyActive) throw new BadRequestException('Tòa hoặc phòng đang tạm dừng');
              if (checkOut <= checkIn || diffDays(checkIn, checkOut) > 3660) {
                throw new BadRequestException('Ngày trả phòng phải sau ngày bắt đầu và tối đa 10 năm mỗi lần ký');
              }
              const advance = lease.advanceFrom === booking.checkIn;
              const deposit = periods.find((period) => period.opening)?.depositCharge ?? prices.rent;
              const anchorDay = Number(checkIn.slice(8));
              Object.assign(patch, { checkIn, checkOut });
              Object.assign(fields, { anchorDay, advanceFrom: advance ? checkIn : null, externalDeposit: 0 });
              await tx.delete(leasePeriods).where(periodTarget);
              await tx.insert(leasePeriods).values(schedule(scope, leaseSchedule(checkIn, checkOut, anchorDay),
                contact.people, prices, advance, advance ? deposit : undefined));
              removedPeriods = periods;
            }
            changes = diffRecords({ ...booking, ...lease }, { ...patch, ...fields });
            await tx.update(leases).set(fields).where(target);
            if (moved) break;
            const defaults = diffRecords(
              { ...pricesOf(lease), people: booking.adults }, { ...prices, people: contact.people },
            );
            if (defaults) {
              const updates = Object.fromEntries(Object.entries(defaults).map(([key, [, value]]) => [key, value])) as Partial<LeasePrices & { people: number }>;
              const { rent, discount, ...utilities } = updates;
              // Cách tính nước gồm hai cột: đổi cùng lúc để kỳ có giá riêng theo người không thành theo người + đồng hồ.
              if ('waterMetered' in utilities || 'waterPerPerson' in utilities) {
                Object.assign(utilities, { waterMetered: prices.waterMetered, waterPerPerson: prices.waterPerPerson });
              }
              const unbilled = and(periodTarget, isNull(leasePeriods.total));
              if (rent !== undefined || discount !== undefined) {
                await tx.update(leasePeriods).set({ rent, discount }).where(and(unbilled, isNotNull(leasePeriods.rentStart)));
              }
              if (Object.keys(utilities).length) {
                await tx.update(leasePeriods).set(utilities).where(and(unbilled, eq(leasePeriods.opening, false)));
              }
            }
            if (endMoved) {
              const result = await moveCheckOut({
                tx, scope, periods, lease, checkIn, checkOut: booking.checkOut, end: checkOut, prices, people: contact.people,
                names, version: change.version, extend: true, active: active && propertyActive,
              });
              patch.checkOut = checkOut;
              await tx.update(leases).set({ anchorDay: result.anchorDay }).where(target);
              changes = {
                ...changes, ...diffRecords(lease, { anchorDay: result.anchorDay }), checkOut: [booking.checkOut, checkOut],
                ...result.changes,
              };
              removedPeriods = result.removed;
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
            const dates = leaseSchedule(booking.checkOut, change.checkOut, anchorDay);
            const last = periods.at(-1)!;
            const prices = fillPrices(change.prices, pricesOf(lease));
            changes = diffRecords({ ...booking, ...lease }, { ...patch, ...prices }) ?? {};
            if (lease.advanceFrom && !last.paidAt) {
              const values = extendClosingPeriod(last, dates[0]!, prices, names, change.version);
              await tx.update(leasePeriods).set(values).where(and(periodTarget, periodTargetKey(last)));
              recordPeriodChanges(changes, last, values);
            }
            await tx.update(leases).set({ anchorDay, ...prices }).where(target);
            await tx.insert(leasePeriods).values(schedule(scope, dates, booking.adults, prices,
              !!lease.advanceFrom, lease.advanceFrom && last.paidAt ? prices.rent : undefined));
            break;
          }
          case 'shorten': {
            // Trả phòng sớm, hoặc dời lại ngày trả đã chọn khi hóa đơn trả phòng chưa thu.
            const result = await moveCheckOut({
              tx, scope, periods, lease, checkIn: booking.checkIn, checkOut: booking.checkOut, end: change.checkOut,
              prices: pricesOf(lease), people: booking.adults, fees: change.fees, names, version: change.version,
              extend: false, active: active && propertyActive,
            });
            patch.checkOut = change.checkOut;
            await tx.update(leases).set({ anchorDay: result.anchorDay }).where(target);
            changes = { ...diffRecords(booking, patch), ...result.changes };
            removedPeriods = result.removed;
            break;
          }
          case 'cancel': {
            if (lastBilled) throw new ConflictException('Đã lập hóa đơn. Hãy dùng trả phòng sớm.');
            if (periods.some(hasReceipts)) throw new ConflictException('Hãy hoàn tác tiền trả trước trước khi hủy hợp đồng');
            Object.assign(patch, { deletedAt: new Date(), deletedById: user.id, deleteReason: change.reason });
            changes = diffRecords(booking, patch);
            break;
          }
          case 'prices':
          case 'sent':
          case 'confirm':
          case 'unbill':
          case 'installment':
          case 'payment':
          case 'undoPayment':
          case 'bill': {
            const options = (change.action === 'payment' || change.action === 'installment') && change.lines.some((line) => line.optionId)
              ? await readPaymentOptions(tx, tenantId, propertyId, true) : [];
            const updates = periodUpdates(change, periods, lease, names, user, options);
            for (const { period, values } of updates) {
              await tx.update(leasePeriods).set(values).where(and(periodTarget, periodTargetKey(period)));
              if (updates.length === 1) changes = diffRecords(period, values);
              else recordPeriodChanges(changes ??= {}, period, values);
            }
            break;
          }
        }
        if (change.action === 'cancel') {
          patch.residents = withoutDocuments(booking.residents);
        } else if (patch.residents || (patch.checkOut && booking.residents.length)) {
          patch.residents = residentsForUpdate(booking, patch.checkOut ?? booking.checkOut, patch.residents ?? booking.residents);
        }
        const [after] = await tx.update(bookings).set(patch).where(and(
          eq(bookings.id, id), eq(bookings.tenantId, tenantId), eq(bookings.propertyId, propertyId), occupying(),
        )).returning();
        if (change.action === 'cancel') removed = await retireBookingImages(tx, booking);
        else if (patch.residents) removed = await linkDocuments(tx, user, after!, booking);
        if (patch.checkIn || patch.checkOut) await this.bookingsService.rebuildClosures(tx, after!);
        const snapshot = snapshotOf(change);
        if (removed) snapshot.removedDocuments = removed;
        if (removedPeriods.length) snapshot.removedPeriods = removedPeriods.map(snapshotOf);
        await this.audit.log(tx, user, {
          action: change.action === 'cancel' ? 'delete' : 'update',
          entityType: 'booking', entityId: id, propertyId, changes, snapshot,
        });
        return { id };
      });
      if (removed) void this.cleanup.run();
      return result;
    } catch (error) {
      rethrowPgError(error);
    }
  }
}
