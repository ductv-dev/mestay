import type { Installment, LeasePeriod, PaymentLine } from '@mestay/shared';
import { expect, it } from 'vitest';
import { ownerMessage } from './owner-message';

const room = { roomName: '105', propertyName: 'Đa Mặn' };
const transfer: PaymentLine = {
  method: 'transfer', amount: 5_916_000, reference: 'PRIVATE',
  account: { bank: 'ACB', number: '001234567019', beneficiary: 'PRIVATE' },
};
const first: Installment = {
  lines: [transfer], received: transfer.amount, paidAt: '2026-12-16T11:12:00Z', collectedBy: 'PRIVATE', advance: false,
};
const second: Installment = {
  ...first, lines: [{ ...transfer, amount: 200_000 }], received: 200_000, paidAt: '2026-12-18T08:29:00Z',
};
const period: LeasePeriod = {
  start: '2026-11-12', end: '2026-12-12', fullEnd: '2026-12-12', startMeter: 8845, endMeter: 8982,
  rentPeriod: { start: '2026-12-12', end: '2027-01-12', fullEnd: '2027-01-12' },
  prices: { rent: 5_200_000, electricityRate: 4500, waterRate: 150_000, waterPerPerson: true, serviceFee: 0, discount: 0 },
  people: 2, total: 6_116_500, paidAt: null, monthlyPrices: null, credit: 0, collection: null,
  invoice: { number: 'MS-01', issuedOn: '2026-12-11', guestName: 'PRIVATE', ...room },
  invoiceLanguage: 'en', sentAt: null, confirmedAt: null, paymentMethod: null, paymentReference: null, collectedBy: null,
  installments: [first, second],
};

it('soạn tin theo kỳ điện nước và kỳ phòng, cộng từng lần CK, chỉ hiện bốn số cuối', () => {
  expect(ownerMessage({ propertyName: 'Tên mới', roomName: 'P205' }, period)).toBe([
    'P105 Đa Mặn - Thanh toán tiền điện nước từ 12/11/2026 - 11/12/2026, tiền phòng từ 12/12/2026 - 11/01/2027',
    'Điện: (8982 - 8845) x 4500 = 616.500',
    'Nước: 300.000',
    'Tiền phòng: 5.200.000',
    'Tổng: 6.116.500',
    'Đã thanh toán: 6.116.000 (CK qua TK 7019, lần 1: 5.916.000-18:12-16/12/2026, lần 2: 200.000-15:29-18/12/2026)',
    'Còn thiếu: 500',
  ].join('\n'));
});

it('tất toán nhiều phương thức không cộng lặp lần trước, trừ đúng phần trả lại', () => {
  const message = ownerMessage(room, {
    ...period, installments: [first], paidAt: '2026-12-18T17:02:00Z',
    collection: { received: 6_116_500, lines: [transfer, { method: 'cash', amount: 300_000 }],
      returned: 99_500, forwarded: 0, retained: 0 },
  });
  expect(message).toContain('Đã thanh toán: 6.116.500');
  expect(message).toContain('lần 2: 300.000 Tiền mặt, trả lại 99.500 Tiền mặt-00:02-19/12/2026');
  expect(message).not.toMatch(/Còn thiếu|PRIVATE|00123456/);
});

it('thu trước khi chưa chốt điện chỉ tính tiền phòng đã trừ giảm giá và tiền dư', () => {
  const message = ownerMessage({ ...room, roomName: 'P105' }, {
    ...period, total: null, endMeter: null, invoice: null, credit: 50_000,
    prices: { ...period.prices, discount: 100_000 }, installments: [{ ...second, advance: true }],
  });
  expect(message).toMatch(/^P105 Đa Mặn - Trả trước tiền phòng từ 12\/12\/2026/);
  expect(message).not.toMatch(/Điện|Nước/);
  expect(message).toContain('Tổng: 5.050.000');
  expect(message).toContain('Đã trả trước: 200.000');
  expect(message).toContain('Còn thiếu tiền phòng: 4.850.000');
});

it('quyết toán có hoàn cọc ghi rõ tiền hoàn và bỏ mã đối soát', () => {
  const message = ownerMessage(room, {
    ...period, installments: [], rentPeriod: null, prices: { ...period.prices, rent: 0 },
    depositUsed: 2_000_000, total: 1_016_500, extras: { cleaning: 100_000, damage: 0, note: '' },
    paidAt: second.paidAt, collection: { lines: [], returned: 983_500, received: -983_500, retained: 0, forwarded: 0,
      refund: { method: 'transfer', reference: 'PRIVATE' } },
  });
  expect(message).toContain('Vệ sinh: 100.000\nTrừ cọc: -2.000.000\nTổng cần hoàn: 983.500');
  expect(message).toContain('Đã hoàn khách: 983.500 (Chuyển khoản, 15:29-18/12/2026)');
  expect(message).not.toMatch(/tiền phòng|PRIVATE|Còn thiếu/);
});

it('tin gửi chủ giữ tổng gốc, ghi thực nhận và không nhắc nợ phần đã bỏ qua', () => {
  const message = ownerMessage(room, {
    ...period, paidAt: '2026-12-19T00:00:00Z',
    collection: { lines: [...first.lines, ...second.lines], received: 6_116_000, waived: 500,
      returned: 0, forwarded: 0, retained: 0 },
  });
  expect(message).toContain('Tổng: 6.116.500\nĐã thanh toán: 6.116.000');
  expect(message).toContain('Đã bỏ qua tiền lẻ: 500');
  expect(message).not.toMatch(/Còn thiếu|lần 3/);
});

it('tin gửi chủ ghi chỉ số nước theo đồng hồ và từng khoản phí khác', () => {
  const message = ownerMessage(room, {
    ...period, startWater: 40, endWater: 46, total: 6_126_500, installments: [],
    prices: {
      ...period.prices, waterPerPerson: false, waterMetered: true, waterRate: 15_000,
      otherFees: [
        { name: 'Gửi xe', amount: 100_000, per: 'unit', quantity: 2 },
        { name: 'Rác', amount: 10_000, per: 'person', quantity: 1 },
      ],
    },
  });
  expect(message).toContain('Nước: (46 - 40) x 15000 = 90.000');
  expect(message).toContain('Gửi xe: 200.000\nRác: 20.000\nTiền phòng: 5.200.000');
  expect(message).toContain('Tổng: 6.126.500');
});
