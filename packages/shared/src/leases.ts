import { addDays, diffDays, endOfMonth } from './dates';
import type { LeasePrices } from './schemas';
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

export function periodPrices(prices: LeasePrices, period: LeaseBillingDates): LeasePrices {
  const rentPeriod = period.rentPeriod === undefined ? period : period.rentPeriod;
  const fee = (amount: number, key: 'water' | 'service') => {
    if (period.opening) return 0;
    if (!period.fees) return prorate(amount, period);
    return period.fees[key] === 'full' ? amount : Math.round(amount * diffDays(period.start, period.end) / 30);
  };
  return {
    ...prices,
    rent: rentPeriod ? prorate(prices.rent, rentPeriod) : 0,
    discount: rentPeriod ? prorate(prices.discount, rentPeriod) : 0,
    electricityRate: period.opening ? 0 : prices.electricityRate,
    waterRate: fee(prices.waterRate, 'water'),
    serviceFee: fee(prices.serviceFee, 'service'),
  };
}

type Adjustments = Pick<LeasePeriod, 'depositCharge' | 'extras'>;

export function leaseBill(prices: LeasePrices, people: number, startMeter: number, endMeter: number, adjustments: Adjustments = {}) {
  const usage = endMeter - startMeter;
  const electricity = usage * prices.electricityRate;
  const water = prices.waterRate * (prices.waterPerPerson ? people : 1);
  const { depositCharge = 0, extras } = adjustments;
  const total = prices.rent + electricity + water + prices.serviceFee - prices.discount
    + depositCharge + (extras?.damage ?? 0) + (extras?.cleaning ?? 0);
  const error = usage < 0 ? 'Chỉ số điện cuối kỳ phải bằng hoặc lớn hơn đầu kỳ'
    : total < 0 ? 'Giảm giá vượt quá tổng chi phí'
    : !Number.isSafeInteger(total) || total > 99_999_999_999_999 ? 'Tổng tiền vượt giới hạn cho phép'
    : null;
  return { usage, electricity, water, total, error };
}

export function nextLeaseBill(
  next: Adjustments & { prices: LeasePrices; people: number; startMeter: number | null; endMeter: number | null },
  startMeter: number,
) {
  if (next.endMeter === null || next.startMeter === startMeter) return null;
  const bill = leaseBill(next.prices, next.people, startMeter, next.endMeter, next);
  const error = bill.usage < 0 ? `Chỉ số mới không được vượt quá số cuối kỳ sau (${next.endMeter} kWh)`
    : bill.error ? `Kỳ sau không hợp lệ. ${bill.error}` : null;
  return { ...bill, error };
}
