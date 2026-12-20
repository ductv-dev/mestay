import type { LeaseChange, PaymentLineInput } from './schemas';
import type { LeaseSettlement } from './types';

export const MAX_RETAINED = 10_000;
export type SurplusAction = Extract<LeaseChange, { action: 'payment' }>['surplus'];

export function leaseDue(total: number, credit: number) {
  return Math.max(0, total - credit);
}

export function availableCredit(period: Pick<LeaseSettlement, 'credit' | 'depositUsed'>) {
  return period.credit + (period.depositUsed ?? 0);
}

export function collectionAmounts(
  total: number, credit: number, lines: Pick<PaymentLineInput, 'amount'>[], surplus?: SurplusAction,
) {
  const tendered = lines.reduce((sum, line) => sum + line.amount, 0);
  const due = leaseDue(total, credit);
  const difference = tendered + credit - total;
  const extra = Math.max(difference, 0);
  const returned = surplus === 'return' ? extra : 0;
  const forwarded = surplus === 'carry' ? extra : 0;
  const retained = extra - returned - forwarded;
  const received = tendered - returned;
  const error = !Number.isSafeInteger(tendered) || tendered + credit > 99_999_999_999_999
    ? 'Tổng thanh toán vượt giới hạn cho phép'
    : !due && lines.length ? 'Kỳ này không cần thu thêm tiền'
    : difference < 0 ? 'Chưa thu đủ tiền'
    : retained > MAX_RETAINED ? 'Tiền dư trên 10.000 đ phải trả lại hoặc chuyển sang kỳ sau'
    : !extra && surplus ? 'Không có tiền dư để xử lý'
    : null;
  return { due, tendered, difference, returned, forwarded, retained, received, error };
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
