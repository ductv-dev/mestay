import type { LeaseChange, PaymentLineInput } from './schemas';
import { diffDays } from './dates';
import type { Installment, LeasePeriod, LeaseSettlement } from './types';

export function paymentTone(date: string, today: string) {
  const days = diffDays(date, today);
  return days >= 7 ? 'red' : days >= 0 ? 'amber' : 'blue';
}

export function installmentTotal(period: { installments?: Installment[] }) {
  return period.installments?.reduce((sum, payment) => sum + payment.received, 0) ?? 0;
}

export function remainingBalance(period: Pick<LeasePeriod, 'total' | 'prices' | 'credit' | 'depositUsed' | 'installments'>) {
  const total = period.total ?? period.prices.rent - period.prices.discount;
  return total - availableCredit(period) - installmentTotal(period);
}

/** collection chứa cả các lần trước để giữ nguyên ràng buộc tất toán và hóa đơn cũ. */
export function paymentHistory(period: LeaseSettlement & {
  installments?: Installment[]; paidAt: string | null; total: number | null;
}) {
  const installments = period.installments ?? [];
  const earlier = installments.map(({ paidAt, collectedBy, lines, received, advance }) => ({
    stage: advance ? 'advance' as const : 'partial' as const,
    paidAt, collectedBy, total: received, credit: 0, paymentMethod: null, paymentReference: null,
    collection: { lines, received, returned: 0, retained: 0, forwarded: 0 },
  }));
  if (!period.paidAt) return earlier;
  const { collection, paymentMethod, paymentReference, collectedBy, paidAt } = period;
  const offset = installments.reduce((sum, item) => sum + item.lines.length, 0);
  return [...earlier, {
    stage: 'final' as const, paidAt, paymentMethod, paymentReference, collectedBy, credit: period.credit,
    total: period.total!, collection: collection && {
      ...collection, received: collection.received - installmentTotal(period), lines: collection.lines.slice(offset),
    },
  }];
}

/** Tất toán bằng nhiều giao dịch: các giao dịch trước giao dịch muộn nhất phải còn thiếu tiền. */
export const EARLIER_RECEIPTS_ERROR = 'Các khoản thu trước khoản muộn nhất đã đủ tiền. Bỏ khoản thừa hoặc sửa thời điểm thanh toán.';

export const MAX_RETAINED = 10_000;
export const MAX_WAIVED = 999;
export type SurplusAction = Extract<LeaseChange, { action: 'payment' }>['surplus'];

export function leaseDue(total: number, credit: number) {
  return Math.max(0, total - credit);
}

export function availableCredit(period: Pick<LeaseSettlement, 'credit' | 'depositUsed'>) {
  return period.credit + (period.depositUsed ?? 0);
}

export function collectionAmounts(
  total: number, credit: number, lines: Pick<PaymentLineInput, 'amount'>[], surplus?: SurplusAction,
  { acceptShortfall, prior = 0, depositCharge = 0 }: {
    acceptShortfall?: boolean; prior?: number; depositCharge?: number;
  } = {},
) {
  const tendered = lines.reduce((sum, line) => sum + line.amount, 0);
  const due = leaseDue(total, credit);
  const difference = tendered + credit - total;
  // credit đã bao gồm các lần thu trước. Không bỏ qua tiền cọc hoặc tất toán khi chưa nhận đồng nào.
  const canWaive = difference < 0 && difference >= -MAX_WAIVED && !surplus
    && tendered + prior > 0 && tendered + credit >= depositCharge;
  const waived = acceptShortfall && canWaive ? -difference : 0;
  const extra = Math.max(difference, 0);
  const returned = surplus === 'return' ? extra : 0;
  const forwarded = surplus === 'carry' ? extra : 0;
  const retained = extra - returned - forwarded;
  const received = tendered - returned;
  const error = !Number.isSafeInteger(tendered) || tendered + credit > 99_999_999_999_999
    ? 'Tổng thanh toán vượt giới hạn cho phép'
    : !due && lines.length ? 'Kỳ này không cần thu thêm tiền'
    : difference < 0 && !waived ? 'Chưa thu đủ tiền'
    : retained > MAX_RETAINED ? 'Tiền dư trên 10.000 đ phải trả lại hoặc chuyển sang kỳ sau'
    : !extra && surplus ? 'Không có tiền dư để xử lý'
    : null;
  return { due, tendered, difference, returned, forwarded, retained, received, canWaive, waived, error };
}

export function paymentEntries(payment: LeaseSettlement & { total: number | null }) {
  if (!payment.collection) {
    return [{
      method: payment.paymentMethod, amount: payment.total!, reference: payment.paymentReference,
      label: undefined, account: undefined, refund: false,
    }];
  }
  const { lines, returned, refund } = payment.collection;
  return [
    ...lines.map((line) => ({ ...line, refund: false })),
    ...(returned ? [{
      method: refund?.method ?? 'cash' as const, amount: -returned, reference: refund?.reference ?? null,
      label: undefined, account: undefined, refund: true,
    }] : []),
  ];
}
