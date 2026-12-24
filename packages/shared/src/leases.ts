import type { WaterMode } from './constants';
import { addDays, diffDays, endOfMonth } from './dates';
import type { LeaseFee, LeasePrices } from './schemas';
import type { LeaseBillingDates, LeaseDates, LeasePeriod } from './types';

export function lastBillingDay(endExclusive: string) {
  return addDays(endExclusive, -1);
}

export const DOCUMENT_RETENTION_MONTHS = 6;

/** Ngày đầu tiên phải gỡ ảnh, tính từ ngày trả phòng theo tháng lịch. */
export function documentExpiry(checkOut: string) {
  return addLeaseMonths(checkOut, DOCUMENT_RETENTION_MONTHS);
}

export function addLeaseMonths(start: string, months: number, anchorDay = Number(start.slice(8))) {
  if (months === 0) return start;
  const monthIndex = Number(start.slice(5, 7)) - 1 + months;
  const year = Number(start.slice(0, 4)) + Math.floor(monthIndex / 12);
  const month = String(monthIndex % 12 + 1).padStart(2, '0');
  const prefix = `${year}-${month}-`;
  const lastDay = Number(endOfMonth(prefix + '01').slice(8));
  return prefix + String(Math.min(anchorDay, lastDay)).padStart(2, '0');
}

export function leaseSchedule(start: string, checkOut: string, anchorDay = Number(start.slice(8))) {
  const periods = [];
  while (start < checkOut) {
    const fullEnd = addLeaseMonths(start, 1, anchorDay);
    const end = fullEnd < checkOut ? fullEnd : checkOut;
    periods.push({ start, end, fullEnd });
    start = end;
  }
  return periods;
}

export function leaseDueDate(period: Pick<LeaseBillingDates, 'start' | 'end' | 'opening'>) {
  return period.opening ? period.start : lastBillingDay(period.end);
}

function prorate(amount: number, period: LeaseDates) {
  return Math.round(amount * diffDays(period.start, period.end) / diffDays(period.start, period.fullEnd));
}

export function waterModeOf(prices: Pick<LeasePrices, 'waterMetered' | 'waterPerPerson'>): WaterMode {
  return prices.waterMetered ? 'meter' : prices.waterPerPerson ? 'person' : 'room';
}

export function withWaterMode<T extends Pick<LeasePrices, 'waterMetered' | 'waterPerPerson'>>(prices: T, mode: WaterMode): T {
  return { ...prices, waterMetered: mode === 'meter', waterPerPerson: mode === 'person' };
}

/** Số tiền một khoản phí khác trong kỳ: theo phòng, nhân số người hoặc nhân số lượng. */
export function leaseFeeAmount(fee: Pick<LeaseFee, 'amount' | 'per' | 'quantity'>, people: number) {
  return fee.amount * (fee.per === 'person' ? people : fee.per === 'unit' ? fee.quantity : 1);
}

export function periodPrices<T extends LeasePrices>(prices: T, period: LeaseBillingDates): T {
  const rentPeriod = period.rentPeriod === undefined ? period : period.rentPeriod;
  const fee = (amount: number, key: 'water' | 'service') => {
    if (period.opening) return 0;
    if (!period.fees) return prorate(amount, period);
    return period.fees[key] === 'full' ? amount : Math.round(amount * diffDays(period.start, period.end) / 30);
  };
  const rate = (amount: number) => period.opening ? 0 : amount;
  return {
    ...prices,
    rent: rentPeriod ? prorate(prices.rent, rentPeriod) : 0,
    discount: rentPeriod ? prorate(prices.discount, rentPeriod) : 0,
    electricityRate: rate(prices.electricityRate),
    // Nước theo đồng hồ là đơn giá mỗi m³ như điện, không chia theo ngày.
    waterRate: prices.waterMetered ? rate(prices.waterRate) : fee(prices.waterRate, 'water'),
    serviceFee: fee(prices.serviceFee, 'service'),
    // Khoản phí khác chia theo ngày như phí dịch vụ, kể cả khi trả phòng sớm.
    ...(prices.otherFees ? { otherFees: prices.otherFees.map((item) => ({ ...item, amount: fee(item.amount, 'service') })) } : {}),
  } as T;
}

type Adjustments = Pick<LeasePeriod, 'depositCharge' | 'extras' | 'startWater' | 'endWater'>;

export function leaseBill(prices: LeasePrices, people: number, startMeter: number, endMeter: number, adjustments: Adjustments = {}) {
  const usage = endMeter - startMeter;
  const electricity = usage * prices.electricityRate;
  // Chưa có chỉ số nước (tạm tính) thì coi như chưa dùng.
  const waterStart = adjustments.startWater ?? 0;
  const waterUsage = prices.waterMetered ? (adjustments.endWater ?? waterStart) - waterStart : 0;
  const water = prices.waterMetered ? waterUsage * prices.waterRate : prices.waterRate * (prices.waterPerPerson ? people : 1);
  const fees = (prices.otherFees ?? []).map((item) => ({ ...item, total: leaseFeeAmount(item, people) }));
  const feesTotal = fees.reduce((sum, item) => sum + item.total, 0);
  const { depositCharge = 0, extras } = adjustments;
  const total = prices.rent + electricity + water + prices.serviceFee + feesTotal - prices.discount
    + depositCharge + (extras?.damage ?? 0) + (extras?.cleaning ?? 0);
  const error = usage < 0 ? 'Chỉ số điện cuối kỳ phải bằng hoặc lớn hơn đầu kỳ'
    : waterUsage < 0 ? 'Chỉ số nước cuối kỳ phải bằng hoặc lớn hơn đầu kỳ'
    : total < 0 ? 'Giảm giá vượt quá tổng chi phí'
    : !Number.isSafeInteger(total) || total > 99_999_999_999_999 ? 'Tổng tiền vượt giới hạn cho phép'
    : null;
  return { usage, electricity, waterUsage, water, fees, feesTotal, total, error };
}

/**
 * Sửa chỉ số cuối kỳ của hóa đơn đã lập: tính lại kỳ sau đã lập nếu số đầu kỳ sau thay đổi.
 * startWater: số nước đầu kỳ sau mới, null khi kỳ sau không tính nước theo đồng hồ.
 */
export function nextLeaseBill(
  next: Adjustments & { prices: LeasePrices; people: number; startMeter: number | null; endMeter: number | null },
  startMeter: number,
  startWater: number | null = null,
) {
  const waterChanged = startWater !== null && next.endWater != null && next.startWater !== startWater;
  if (next.endMeter === null || (next.startMeter === startMeter && !waterChanged)) return null;
  const bill = leaseBill(next.prices, next.people, startMeter, next.endMeter, {
    ...next, startWater: waterChanged ? startWater : next.startWater,
  });
  const error = bill.usage < 0 ? `Chỉ số mới không được vượt quá số cuối kỳ sau (${next.endMeter} kWh)`
    : bill.waterUsage < 0 ? `Chỉ số nước mới không được vượt quá số cuối kỳ sau (${next.endWater} m³)`
    : bill.error ? `Kỳ sau không hợp lệ. ${bill.error}` : null;
  return { ...bill, startWater: waterChanged ? startWater : next.startWater ?? null, error };
}

/** Kỳ thu tối thiểu để kiểm tra dời ngày trả, dùng chung cho bản ghi của API và `LeasePeriod` của web. */
export interface CheckoutMovePeriod {
  opening?: boolean | null;
  start: string;
  end: string;
  fullEnd: string;
  /** Ngày đầu khoảng tiền phòng thu ở kỳ này, null khi kỳ không thu tiền phòng. */
  rentStart: string | null;
  total: number | null;
  paidAt: unknown;
  installments?: readonly unknown[] | null;
  credit: number;
}

export type CheckoutMove =
  | { error: string; conflict: boolean }
  | {
    error: null;
    /** Số hóa đơn đã lập nhưng chưa thu sẽ bị hủy để lập lại theo ngày mới. */
    voided: number;
    /** Ngày kết thúc mới của kỳ chứa ngày trả: ngày trả mới, hoặc cuối kỳ khi phải thêm kỳ sau. */
    lastEnd: string;
    /** Thêm kỳ mới sau kỳ cuối hiện tại. */
    extended: boolean;
  };

/**
 * Kiểm tra dời ngày trả của hợp đồng về `end`, sớm hơn hoặc muộn hơn ngày trả hiện tại.
 * Giữ nguyên các kỳ trước ngày mới, kể cả đã lập hóa đơn và đã thu. Kỳ bị cắt, bị bỏ hoặc được nối dài
 * phải chưa thu; kỳ đã lập hóa đơn chưa thu thì hủy hóa đơn để lập lại.
 * `extend = false` (trả phòng sớm) chỉ cho dời trong kỳ cuối, ở thêm sang kỳ sau dùng Gia hạn hoặc Sửa hợp đồng.
 */
export function checkoutMove(
  periods: readonly CheckoutMovePeriod[],
  lease: { checkIn: string; checkOut: string; advanceFrom: string | null },
  end: string,
  extend: boolean,
): CheckoutMove {
  const fail = (error: string, conflict = false) => ({ error, conflict });
  const received = (period: CheckoutMovePeriod) => !!period.paidAt || !!period.installments?.length;
  if (end === lease.checkOut) return fail('Ngày trả mới trùng ngày trả hiện tại');
  if (end <= lease.checkIn) return fail('Ngày trả phải sau ngày bắt đầu hợp đồng');
  if (lease.advanceFrom && end <= lease.advanceFrom) return fail('Ngày trả phải sau ngày bắt đầu thu trước');
  if (end < lease.checkOut) {
    // Kỳ bị cắt hoặc bỏ, và kỳ thu trước tiền phòng của khoảng sau ngày trả mới.
    const affected = periods.filter((period) => (!period.opening && period.end > end)
      || (period.rentStart !== null && period.rentStart >= end));
    if (affected.some((period) => period.installments?.length)) {
      return fail('Hãy hoàn tác khoản thu trước của kỳ sắp bỏ trước khi đổi ngày trả', true);
    }
    if (affected.some((period) => period.paidAt)) {
      return fail('Ngày trả mới cắt vào kỳ đã thu tiền. Hãy hoàn tác đã thu của kỳ đó trước.', true);
    }
    if (affected.some((period) => period.start >= end && period.credit > 0)) {
      return fail('Còn tiền dư chuyển sang kỳ sắp bỏ. Hãy hoàn tác khoản thu và trả lại tiền dư trước.', true);
    }
    return { error: null, voided: affected.filter((period) => period.total !== null).length, lastEnd: end, extended: false };
  }
  const last = periods.filter((period) => !period.opening).at(-1)!;
  const cut = last.end < last.fullEnd;
  const lastEnd = !cut ? last.end : end < last.fullEnd ? end : last.fullEnd;
  const extended = end > lastEnd;
  if (extended && !extend) return fail('Chỉ dời được ngày trả trong kỳ cuối. Muốn ở thêm, hãy dùng Gia hạn.');
  if (diffDays(lease.checkOut, end) > 3660) return fail('Dời ngày trả tối đa 10 năm mỗi lần');
  if (cut && received(last)) {
    return fail('Hóa đơn trả phòng đã thu. Hãy hoàn tác đã thu trước khi dời ngày trả, hoặc dùng Gia hạn để ở thêm.', true);
  }
  if (!cut && lease.advanceFrom && !last.paidAt && last.installments?.length) {
    return fail('Hãy hoàn tác các lần thu một phần trên hóa đơn trả phòng trước khi gia hạn.', true);
  }
  return { error: null, voided: cut && last.total !== null ? 1 : 0, lastEnd, extended };
}
