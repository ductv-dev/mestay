import type { LeasePeriod } from '@mestay/shared';
import { expect, it } from 'vitest';
import { formatBillingPeriod } from './format';
import { invoiceContent } from './lease-invoice';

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
