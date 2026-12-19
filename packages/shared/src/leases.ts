import { addDays, diffDays, endOfMonth } from './dates';
import type { LeasePrices } from './schemas';

export function lastBillingDay(endExclusive: string) {
  return addDays(endExclusive, -1);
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

export function periodPrices(
  prices: LeasePrices,
  period: { start: string; end: string; fullEnd: string },
): LeasePrices {
  const days = diffDays(period.start, period.end);
  const fullDays = diffDays(period.start, period.fullEnd);
  const prorate = (amount: number) => Math.round(amount * days / fullDays);
  return {
    ...prices,
    rent: prorate(prices.rent),
    waterRate: prorate(prices.waterRate),
    serviceFee: prorate(prices.serviceFee),
    discount: prorate(prices.discount),
  };
}

export function leaseBill(prices: LeasePrices, people: number, startMeter: number, endMeter: number) {
  const usage = endMeter - startMeter;
  const electricity = usage * prices.electricityRate;
  const water = prices.waterRate * (prices.waterPerPerson ? people : 1);
  const total = prices.rent + electricity + water + prices.serviceFee - prices.discount;
  const error = usage < 0 ? 'Chỉ số điện cuối kỳ phải bằng hoặc lớn hơn đầu kỳ'
    : total < 0 ? 'Giảm giá vượt quá tổng chi phí'
    : !Number.isSafeInteger(total) || total > 99_999_999_999_999 ? 'Tổng tiền vượt giới hạn cho phép'
    : null;
  return { usage, electricity, water, total, error };
}

export function nextLeaseBill(
  next: { prices: LeasePrices; people: number; startMeter: number | null; endMeter: number | null },
  startMeter: number,
) {
  if (next.endMeter === null || next.startMeter === startMeter) return null;
  const bill = leaseBill(next.prices, next.people, startMeter, next.endMeter);
  const error = bill.usage < 0 ? `Chỉ số mới không được vượt quá số cuối kỳ sau (${next.endMeter} kWh)`
    : bill.error ? `Kỳ sau không hợp lệ. ${bill.error}` : null;
  return { ...bill, error };
}
