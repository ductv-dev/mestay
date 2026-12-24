import type { LeasePeriod } from '@mestay/shared';
import { expect, it } from 'vitest';
import { formatBillingPeriod } from './format';
import { dataUrlFile, invoiceContent, isInAppBrowser } from './lease-invoice';

const period: LeasePeriod = {
  start: '2026-08-09', end: '2026-09-09', fullEnd: '2026-09-09', startMeter: 120, endMeter: 200,
  prices: { rent: 3_000_000, electricityRate: 3500, waterRate: 50_000, waterPerPerson: true, serviceFee: 80_000, discount: 100_000 },
  people: 2, total: 3_360_000, paidAt: null, monthlyPrices: null, credit: 0, collection: null,
  invoice: { number: 'MS-0123', issuedOn: '2026-09-08', guestName: 'Mai', propertyName: 'NM Home', roomName: '108' },
  invoiceLanguage: null, sentAt: null, confirmedAt: null, paymentMethod: null, paymentReference: null, collectedBy: null,
};

it.each([
  ['vi', 'Hóa đơn thuê phòng', '09/08/2026 – 08/09/2026'],
  ['ru', 'Счёт за аренду', '09.08.2026 – 08.09.2026'],
  ['en', 'Rental invoice', '2026-08-09 – 2026-09-08'],
  ['zh', '租房账单', '2026-08-09 – 2026-09-08'],
  ['ko', '월세 청구서', '2026-08-09 – 2026-09-08'],
] as const)('xuất %s đúng kỳ, số điện, tiền nước và tổng tiền', (language, title, dates) => {
  const content = invoiceContent(period, language);
  expect(content.title).toBe(title);
  expect(content.text).toContain(dates);
  expect(content.text).toContain('MS-0123');
  expect(content.text).toContain('120 → 200 kWh');
  expect(content.text).toContain('80 kWh');
  expect(content.charges[2]![1].replace(/\D/g, '')).toBe('100000');
  expect(content.amount.replace(/\D/g, '')).toBe('3360000');
  expect(content.footer).toMatch(/MeStay.*mestay\.io\.vn$/);
  expect(content.text.endsWith(content.footer)).toBe(true);
});

it.each(['vi', 'ru', 'en', 'zh', 'ko'] as const)('hóa đơn %s trừ khoản đã nhận và không lộ ghi chú', (language) => {
  const content = invoiceContent({ ...period, credit: 60_000, installments: [{
    received: 1_000_000, advance: true, paidAt: '2026-08-30T03:00:00Z', collectedBy: 'PRIVATE',
    lines: [{ method: 'cash', amount: 1_000_000, reference: 'PRIVATE' }],
  }] }, language);
  expect(content.amount.replace(/\D/g, '')).toBe('2300000');
  expect(content.text).not.toContain('PRIVATE');
});

it('ẩn thông tin đối soát nội bộ trong bản khách nhận', () => {
  const content = invoiceContent({
    ...period, paidAt: '2026-09-09T03:00:00.000Z', paymentMethod: 'transfer',
    paymentReference: 'REF-PRIVATE', collectedBy: 'Lễ tân',
  }, 'en');
  expect(content.text).toContain('Paid · Bank transfer');
  expect(content.text).not.toContain('REF-PRIVATE');
  expect(content.text).not.toContain('Lễ tân');
  expect(formatBillingPeriod(period.start, period.end)).toBe('09/08/2026 – 08/09/2026');
});

it('chỉ in tài khoản được chọn, trừ dư kỳ trước và phân biệt phần trả lại trên biên nhận', () => {
  const account = { bank: 'Ngân hàng A', number: '001234', beneficiary: 'NGUYEN VAN A' };
  const credited = { ...period, credit: 60_000 };
  const invoice = invoiceContent(credited, 'en', account);
  expect(invoice.amount).toBe('3,300,000 VND');
  expect(invoice.text).toContain('Previous credit: -60,000 VND');
  expect(invoice.text).toContain('Account number: 001234');
  const receipt = invoiceContent({
    ...credited, paidAt: '2026-09-09T03:00:00.000Z',
    collection: {
      lines: [
        { method: 'transfer', amount: 2_000_000, reference: 'PRIVATE', account },
        { method: 'cash', amount: 1_400_000 },
      ],
      received: 3_300_000, returned: 100_000, forwarded: 0, retained: 0,
    },
  }, 'en', account);
  expect(receipt.text).toContain('Bank transfer 2,000,000 VND');
  expect(receipt.text).toContain('Cash 1,400,000 VND');
  expect(receipt.text).toContain('Cash returned 100,000 VND');
  expect(receipt.text).not.toMatch(/001234|PRIVATE/);
});

it('biên nhận nhiều giao dịch hiện giờ Việt Nam và không lặp khoản đã thu', () => {
  const first = { method: 'cash' as const, amount: 3_000_000, reference: 'PRIVATE' };
  const receipt = invoiceContent({
    ...period, paidAt: '2026-09-30T17:01:00.000Z',
    installments: [{ paidAt: '2026-09-30T16:59:00.000Z', collectedBy: 'PRIVATE', advance: false,
      received: first.amount, lines: [first] }],
    collection: { lines: [first, { method: 'transfer', amount: 360_000 }], received: 3_360_000, returned: 0, retained: 0, forwarded: 0 },
  }, 'vi');
  expect(receipt.note).toContain('3.000.000 VND (23:59 30/09/2026)');
  expect(receipt.note).toContain('360.000 VND (00:01 01/10/2026)');
  expect(receipt.note.match(/3\.000\.000/g)).toHaveLength(1);
  expect(receipt.text).not.toContain('PRIVATE');
});

it('đổi ảnh data URL sang file để chia sẻ', async () => {
  const file = dataUrlFile(`data:image/png;base64,${btoa('PNG\u0001\u00ff')}`, 'MS-0123-vi.png');
  expect(file.name).toBe('MS-0123-vi.png');
  expect(file.type).toBe('image/png');
  expect([...new Uint8Array(await file.arrayBuffer())]).toEqual([80, 78, 71, 1, 255]);
});

it.each([
  ['Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile Safari/537.36 Zalo android/12100714', true],
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Mobile/15E148 [FBAN/FBIOS;FBAV/490.0]', true],
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Version/18.1 Mobile/15E148 Safari/604.1', false],
  ['Mozilla/5.0 (Linux; Android 14; Pixel 9a) Chrome/131.0 Mobile Safari/537.36', false],
])('nhận biết trình duyệt trong ứng dụng nhắn tin: %s', (userAgent, expected) => {
  expect(isInAppBrowser(userAgent)).toBe(expected);
});

it('hóa đơn nhận phòng gồm tiền phòng kỳ đầu và tiền cọc, không tính điện nước', () => {
  const content = invoiceContent({
    ...period, opening: true, startMeter: 120, endMeter: 120, total: 9_000_000, depositCharge: 6_000_000,
    prices: { ...period.prices, electricityRate: 0, waterRate: 0, serviceFee: 0, discount: 0 },
    rentPeriod: { start: period.start, end: period.end, fullEnd: period.fullEnd },
  }, 'vi');
  expect(content.charges.map(([label]) => label)).toEqual(['Tiền phòng', 'Tiền cọc', 'Giảm giá']);
  expect(content.text).not.toContain('kWh');
  expect(content.amount.replace(/\D/g, '')).toBe('9000000');
});

it('thu trước ghi khoảng thuê của tiền phòng, quyết toán trừ cọc và báo hoàn tiền không lộ mã giao dịch', () => {
  const advance = invoiceContent({ ...period, rentPeriod: { start: '2026-09-09', end: '2026-10-09', fullEnd: '2026-10-09' } }, 'vi');
  expect(advance.charges[0]).toEqual(['Tiền phòng', '3.000.000', '09/09/2026 – 08/10/2026']);
  const settlement = {
    ...period, rentPeriod: null, total: 460_000, depositUsed: 3_000_000, confirmedAt: '2026-09-09T02:00:00.000Z',
    prices: { ...period.prices, rent: 0, discount: 0 }, extras: { damage: 100_000, cleaning: 0, note: 'Vỡ cốc' },
  };
  const due = invoiceContent(settlement, 'en');
  expect(due.charges.map(([label]) => label)).toEqual(['Electricity', 'Water', 'Service fee', 'Damage charge', 'Deposit applied']);
  expect(due.totalLabel).toBe('Refund due');
  expect(due.amount.replace(/\D/g, '')).toBe('2540000');
  const refunded = invoiceContent({
    ...settlement, paidAt: '2026-09-10T03:00:00.000Z',
    collection: { lines: [], received: -2_540_000, returned: 2_540_000, forwarded: 0, retained: 0, refund: { method: 'transfer', reference: 'FT-PRIVATE' } },
  }, 'en');
  expect(refunded.text).toContain('Refunded: 2,540,000 VND');
  expect(refunded.text).toContain('Bank transfer 2,540,000 VND');
  expect(refunded.text).toContain('Vỡ cốc');
  expect(refunded.text).not.toContain('FT-PRIVATE');
});

it('biên nhận trừ phần tiền lẻ bỏ qua và hiện số thực thanh toán', () => {
  const receipt = invoiceContent({
    ...period, opening: true, endMeter: period.startMeter, total: 200_800, paidAt: '2026-09-09T03:00:00Z',
    prices: { ...period.prices, rent: 200_800, discount: 0, serviceFee: 0, electricityRate: 0, waterRate: 0 },
    collection: { received: 200_000, waived: 800, lines: [{ method: 'transfer', amount: 200_000 }],
      forwarded: 0, retained: 0, returned: 0 },
  }, 'vi');
  expect(receipt.text).toContain('Bỏ qua tiền lẻ: -800 VND');
  expect(receipt.text).toContain('Đã thanh toán: 200.000 VND');
});

const meteredPeriod: LeasePeriod = {
  ...period, startWater: 40, endWater: 46, total: 3_590_000,
  prices: {
    ...period.prices, waterPerPerson: false, waterMetered: true, waterRate: 15_000,
    otherFees: [
      { name: 'Gửi xe', amount: 100_000, per: 'unit', quantity: 2 },
      { name: 'Rác', amount: 20_000, per: 'person', quantity: 1 },
    ],
  },
};

it.each(['vi', 'ru', 'en', 'zh', 'ko'] as const)('hóa đơn %s in chỉ số nước theo đồng hồ và từng khoản phí khác', (language) => {
  const content = invoiceContent(meteredPeriod, language);
  expect(content.text).toContain('40 → 46 m³');
  expect(content.text).toContain('6 m³ × ');
  const fees = content.charges.filter(([label]) => label === 'Gửi xe' || label === 'Rác');
  expect(fees.map(([, value]) => value.replace(/\D/g, ''))).toEqual(['200000', '40000']);
  expect(fees[0]![2]).toMatch(/^2 × 100.000$/);
  expect(content.amount.replace(/\D/g, '')).toBe('3590000');
});
