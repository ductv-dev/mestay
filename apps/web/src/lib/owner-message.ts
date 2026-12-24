import {
  availableCredit, installmentTotal, lastBillingDay, leaseBill, paymentEntries, paymentHistory, PAYMENT_LABELS,
  type LeaseDetail, type LeasePeriod,
} from '@mestay/shared';
import { formatDate, formatNumber } from './format';

const time = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function paymentTime(iso: string) {
  const date = new Date(iso);
  const day = date.toLocaleDateString('en-GB', { timeZone: 'Asia/Ho_Chi_Minh' });
  return `${time.format(date)}-${day}`;
}

function range({ start, end }: Pick<LeasePeriod, 'start' | 'end'>) {
  return `${formatDate(start)} - ${formatDate(lastBillingDay(end))}`;
}

function paymentDetails(period: LeasePeriod) {
  // Một lần ghi nhận có thể gồm nhiều phương thức. Bỏ lần tất toán không phát sinh giao dịch.
  const receipts = paymentHistory(period).map((item) => ({
    time: paymentTime(item.paidAt),
    entries: paymentEntries(item).map((line) => {
      const method = line.method === 'transfer' && line.account
        ? `CK qua TK ${line.account.number.slice(-4)}`
        : line.method ? PAYMENT_LABELS[line.method] : '';
      return { method, amount: formatNumber(Math.abs(line.amount)), refund: line.refund };
    }),
  })).filter((item) => item.entries.length);
  if (!receipts.length) return '';
  const first = receipts[0]!.entries[0]!;
  if (receipts.length === 1 && receipts[0]!.entries.length === 1) {
    return ` (${[first.method, receipts[0]!.time].filter(Boolean).join(', ')})`;
  }
  const sameMethod = receipts.every(({ entries }) =>
    entries.length === 1 && entries[0]!.method === first.method && entries[0]!.refund === first.refund);
  const details = receipts.map(({ entries, time }, index) => {
    const prefix = receipts.length > 1 ? `lần ${index + 1}: ` : '';
    const amounts = entries.map(({ amount, method, refund }) => {
      if (sameMethod) return amount;
      return [refund ? 'trả lại' : '', amount, method].filter(Boolean).join(' ');
    });
    return `${prefix}${amounts.join(', ')}-${time}`;
  });
  if (sameMethod && first.method) details.unshift(first.method);
  return ` (${details.join(', ')})`;
}

export function ownerMessage(lease: Pick<LeaseDetail, 'roomName' | 'propertyName'>, period: LeasePeriod) {
  const { roomName, propertyName } = period.invoice ?? lease;
  const room = /^\d/.test(roomName) ? `P${roomName}` : roomName;
  const { prices, startMeter, endMeter, total, collection, extras } = period;
  const rent = period.rentPeriod === undefined ? period : period.rentPeriod;
  const utilities = !period.opening && total !== null;
  const items = [];
  if (utilities) items.push(`tiền điện nước từ ${range(period)}`);
  if (rent) items.push(`tiền phòng từ ${range(rent)}`);
  const lines = [`${room} ${propertyName} - ${total === null ? 'Trả trước' : 'Thanh toán'} ${items.join(', ')}`];
  function add(label: string, amount?: number) {
    if (amount) lines.push(`${label}: ${formatNumber(amount)}`);
  }

  if (utilities && startMeter !== null && endMeter !== null) {
    const { startWater = null, endWater = null } = period;
    const { electricity, water, fees } = leaseBill(prices, period.people, startMeter, endMeter, { startWater, endWater });
    lines.push(`Điện: (${endMeter} - ${startMeter}) x ${prices.electricityRate} = ${formatNumber(electricity)}`);
    lines.push(prices.waterMetered && startWater !== null && endWater !== null
      ? `Nước: (${endWater} - ${startWater}) x ${prices.waterRate} = ${formatNumber(water)}`
      : `Nước: ${formatNumber(water)}`);
    add('Dịch vụ', prices.serviceFee);
    for (const fee of fees) add(fee.name, fee.total);
  }
  if (rent) {
    add('Tiền phòng', prices.rent);
    add('Giảm giá', -prices.discount);
  }
  add('Tiền cọc', period.depositCharge);
  add('Hư hỏng', extras?.damage);
  add('Vệ sinh', extras?.cleaning);
  add('Trừ cọc', -(period.depositUsed ?? 0));
  add('Trừ dư kỳ trước', -period.credit);

  const due = (total ?? prices.rent - prices.discount) - availableCredit(period);
  const received = collection?.received ?? (period.paidAt ? total! : installmentTotal(period));
  lines.push(`${due < 0 ? 'Tổng cần hoàn' : 'Tổng'}: ${formatNumber(Math.abs(due))}`);
  const label = received < 0 ? 'Đã hoàn khách' : total === null ? 'Đã trả trước' : 'Đã thanh toán';
  lines.push(`${label}: ${formatNumber(Math.abs(received))}${paymentDetails(period)}`);
  if (collection?.waived) add('Đã bỏ qua tiền lẻ', collection.waived);
  else if (due > received) add(total === null ? 'Còn thiếu tiền phòng' : 'Còn thiếu', due - received);
  if (!period.paidAt && due < received) add('Dư', received - due);
  add('Chuyển kỳ sau', collection?.forwarded);
  add('Chênh lệch đã giữ', collection?.retained);
  return lines.join('\n');
}
