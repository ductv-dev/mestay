import { addDays, checkoutMove, type CheckoutMove, type LeaseDetail, type LeasePeriod } from '@mestay/shared';

export type CheckoutLease = Pick<LeaseDetail, 'periods' | 'checkIn' | 'checkOut' | 'advanceFrom'>;

/** Kiểm tra dời ngày trả về `end` theo cùng quy tắc với API. */
export function checkoutPlan(lease: CheckoutLease, end: string, extend: boolean): CheckoutMove {
  const periods = lease.periods.map((period) => ({ ...period, rentStart: period.rentPeriod?.start ?? null }));
  return checkoutMove(periods, lease, end, extend);
}

/**
 * Đã trả phòng sớm: kỳ cuối bị cắt và có cách tính nước, dịch vụ do trả sớm đặt.
 * Hợp đồng ký kết thúc giữa kỳ cũng có kỳ cuối ngắn nhưng không có `fees`.
 */
export function checkedOutEarly(lease: CheckoutLease) {
  const last = lease.periods.at(-1);
  return !!last && !!last.fees && last.end < last.fullEnd;
}

/** Ngày trả muộn nhất chọn được trong kỳ. Kỳ cuối đã trả sớm được kéo lại tới cuối kỳ đầy đủ. */
export function latestCheckout(lease: CheckoutLease, period: LeasePeriod) {
  return period === lease.periods.at(-1) && checkedOutEarly(lease) ? period.fullEnd : period.end;
}

/**
 * Các kỳ chọn được khi trả phòng sớm hoặc dời lại ngày trả, kèm ngày trả muộn nhất của từng kỳ.
 * Ngày trả càng sớm thì càng nhiều kỳ bị đổi, nên thử ngày sớm nhất trong kỳ là đủ.
 */
export function checkoutChoices(lease: CheckoutLease) {
  return lease.periods.filter((period) => !period.opening).flatMap((period) => {
    const latest = latestCheckout(lease, period);
    const earliest = addDays(period.start, 1);
    const probe = earliest !== lease.checkOut ? earliest : latest;
    if (probe === lease.checkOut || probe > latest) return [];
    return checkoutPlan(lease, probe, false).error === null ? [{ period, latest }] : [];
  });
}
