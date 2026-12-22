import { describe, expect, it } from 'vitest';
import { collectionAmounts, leaseDue, paymentEntries, paymentHistory, paymentTone } from './lease-payments';
import { leaseChangeSchema, paymentOptionSchema } from './schemas';

describe('Thanh toán thuê tháng', () => {
  it.each(['payment', 'installment'])('chặn năm nhập thiếu ở từng giao dịch và thời điểm chung của %s', (action) => {
    const key = { action, version: 1, start: '2026-10-09' };
    const line = { method: 'cash', amount: 200_000 };
    const wrong = '0026-11-08T06:00:00.000Z';
    const correct = '2026-11-08T06:00:00.000Z';
    const badLine = leaseChangeSchema.safeParse({ ...key, lines: [line, { ...line, paidAt: wrong }] });
    expect(badLine.error?.issues[0]).toMatchObject({ path: ['lines', 1, 'paidAt'], message: expect.stringContaining('4 chữ số') });
    expect(leaseChangeSchema.safeParse({ ...key, lines: [line], paidAt: wrong }).success).toBe(false);
    expect(leaseChangeSchema.safeParse({ ...key, lines: [line, { ...line, paidAt: correct }] }).success).toBe(true);
  });

  it('chặn năm nhập thiếu khi hoàn tiền không có dòng thu', () => {
    expect(leaseChangeSchema.safeParse({
      action: 'payment', version: 1, start: '2026-10-09', lines: [], refund: { method: 'cash' },
      paidAt: '0026-11-08T06:00:00.000Z',
    }).success).toBe(false);
  });

  it('cảnh báo theo hạn hóa đơn kể cả khi khách đã trả trước', () => {
    const due = '2026-12-28';
    expect(paymentTone(due, '2026-12-27')).toBe('blue');
    expect(paymentTone(due, due)).toBe('amber');
    expect(paymentTone(due, '2027-01-03')).toBe('amber');
    expect(paymentTone(due, '2027-01-04')).toBe('red');
  });

  it('tách khoản trả trước và lần cuối, chỉ hoàn tiền dư đúng một lần', () => {
    const first = { method: 'cash', amount: 300_000 } as const;
    const last = { method: 'card', amount: 800_000 } as const;
    const history = paymentHistory({
      total: 1_000_000, credit: 50_000, paidAt: '2026-08-31T17:00:00.000Z',
      paymentMethod: null, paymentReference: null, collectedBy: 'B',
      installments: [{ advance: true, received: 300_000, lines: [first], collectedBy: 'A', paidAt: '2026-08-31T16:59:00.000Z' }],
      collection: { lines: [first, last], received: 950_000, returned: 150_000, retained: 0, forwarded: 0 },
    });
    expect(history.map((h) => [h.stage, h.collectedBy, h.collection?.received, h.credit])).toEqual([
      ['advance', 'A', 300_000, 0], ['final', 'B', 650_000, 50_000],
    ]);
    expect(history.flatMap((item) => paymentEntries(item).map((entry) => entry.amount))).toEqual([300_000, 800_000, -150_000]);
  });

  const split = [{ amount: 70_000 }, { amount: 40_000 }];
  it('chỉ bỏ qua phần thiếu dưới 1.000 đ khi chấp nhận và đã thực nhận tiền', () => {
    const paid = [{ amount: 200_000 }];
    const accept = { acceptShortfall: true };
    expect(collectionAmounts(200_800, 0, paid).error).toBeTruthy();
    expect(collectionAmounts(200_800, 0, paid, undefined, accept)).toMatchObject({
      error: null, received: 200_000, waived: 800, returned: 0, forwarded: 0, retained: 0,
    });
    expect(collectionAmounts(200_999, 0, paid, undefined, accept).waived).toBe(999);
    expect(collectionAmounts(201_000, 0, paid, undefined, accept).error).toBeTruthy();
    expect(collectionAmounts(200_800, 0, paid, 'carry', accept).error).toBeTruthy();
    expect(collectionAmounts(200_800, 0, paid, undefined, { ...accept, depositCharge: 200_800 }).error).toBeTruthy();
    expect(collectionAmounts(800, 0, [], undefined, accept).error).toBeTruthy();
    expect(collectionAmounts(200_800, 200_000, [], undefined, { ...accept, prior: 200_000 }))
      .toMatchObject({ error: null, received: 0, waived: 800 });
  });

  it('nhận đúng tiền, chênh tối đa 10.000 và chặn thiếu hoặc dư lớn chưa xử lý', () => {
    expect(collectionAmounts(110_000, 0, split)).toMatchObject({ received: 110_000, retained: 0, error: null });
    expect(collectionAmounts(100_000, 0, split)).toMatchObject({ received: 110_000, retained: 10_000, error: null });
    expect(collectionAmounts(99_999, 0, split).error).toBeTruthy();
    expect(collectionAmounts(99_999, 0, split, 'accept').error).toBeTruthy();
    expect(collectionAmounts(110_001, 0, split).error).toBeTruthy();
    expect(collectionAmounts(100, 0, [{ amount: 99_999_999_999_999 }, { amount: 1 }], 'carry').error).toBeTruthy();
  });
  it('khấu trừ dư cũ một lần, phân biệt trả lại và chuyển tiếp', () => {
    expect(leaseDue(100_000, 20_000)).toBe(80_000);
    expect(collectionAmounts(100_000, 20_000, split, 'carry'))
      .toMatchObject({ due: 80_000, received: 110_000, forwarded: 30_000, returned: 0, error: null });
    expect(collectionAmounts(100_000, 20_000, split, 'return'))
      .toMatchObject({ received: 80_000, returned: 30_000, forwarded: 0, error: null });
    expect(collectionAmounts(50_000, 80_000, [], 'carry'))
      .toMatchObject({ due: 0, received: 0, forwarded: 30_000, error: null });
    expect(collectionAmounts(50_000, 80_000, [], 'return'))
      .toMatchObject({ received: -30_000, returned: 30_000, error: null });
    expect(collectionAmounts(50_000, 50_000, []).error).toBeNull();
    expect(collectionAmounts(50_000, 50_000, split, 'carry').error).toBeTruthy();
  });
  it('lưu đủ ngân hàng, người nhận và cả số 0 đầu tài khoản', () => {
    const account = { bank: 'VCB', number: '00123', beneficiary: 'Nguyễn Văn A' };
    const option = { method: 'transfer', label: 'VCB chủ nhà', account };
    expect(paymentOptionSchema.parse(option)).toEqual(option);
    for (const key of Object.keys(account)) {
      expect(paymentOptionSchema.safeParse({ ...option, account: { ...account, [key]: ' ' } }).success).toBe(false);
    }
    expect(paymentOptionSchema.safeParse({ ...option, method: 'cash' }).success).toBe(false);
  });
  it('đối soát từng dòng và tiền mặt trả lại, đọc được khoản thu cũ', () => {
    const legacy = { total: 90_000, paymentMethod: 'cash' as const, paymentReference: 'ABC', collectedBy: 'Mai', credit: 0, collection: null };
    expect(paymentEntries(legacy)).toMatchObject([{ method: 'cash', amount: 90_000, reference: 'ABC' }]);
    const entries = paymentEntries({ ...legacy, collection: {
      lines: [{ method: 'transfer', amount: 70_000 }, { method: 'cash', amount: 40_000 }],
      received: 90_000, returned: 20_000, forwarded: 0, retained: 0,
    } });
    expect(entries.filter((entry) => entry.method === 'transfer').map((entry) => entry.amount)).toEqual([70_000]);
    expect(entries.filter((entry) => entry.method === 'cash').map((entry) => entry.amount)).toEqual([40_000, -20_000]);
    expect(entries.reduce((sum, entry) => sum + entry.amount, 0)).toBe(90_000);
  });
});
