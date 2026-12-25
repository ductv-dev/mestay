import { expect, it } from 'vitest';
import { diffRecords } from './audit.service';

it('không ghi thay đổi khi JSON chỉ khác thứ tự khóa (JSONB tự xếp lại khóa)', () => {
  const stored = { otherFees: [{ per: 'unit', name: 'Gửi xe', amount: 100_000, quantity: 2 }] };
  expect(diffRecords(stored, { otherFees: [{ name: 'Gửi xe', amount: 100_000, per: 'unit', quantity: 2 }] })).toBeNull();
  expect(diffRecords(stored, { otherFees: [{ name: 'Gửi xe', amount: 120_000, per: 'unit', quantity: 2 }] }))
    .toEqual({ otherFees: [stored.otherFees, [{ name: 'Gửi xe', amount: 120_000, per: 'unit', quantity: 2 }]] });
  // Thứ tự phần tử trong mảng vẫn là thay đổi.
  expect(diffRecords({ list: [1, 2] }, { list: [2, 1] })).toEqual({ list: [[1, 2], [2, 1]] });
});

it('chỉ ghi giờ chiếm phòng của lượt thuê giờ, bỏ giờ trigger tính cho booking theo đêm', () => {
  const night = { hourly: false, checkOut: '2026-05-02', startsAt: '2026-05-01 14:00:00', endsAt: '2026-05-02 12:00:00', blockedUntil: '2026-05-02 12:30:00' };
  expect(diffRecords(night, { ...night, checkOut: '2026-05-03', endsAt: '2026-05-03 12:00:00', blockedUntil: '2026-05-03 12:30:00' }))
    .toEqual({ checkOut: ['2026-05-02', '2026-05-03'] });
  const hour = { ...night, hourly: true, endsAt: '2026-05-01 17:00:00', blockedUntil: '2026-05-01 17:30:00' };
  expect(diffRecords(hour, { ...hour, endsAt: '2026-05-01 18:00:00', blockedUntil: '2026-05-01 18:30:00' }))
    .toEqual({ endsAt: ['2026-05-01 17:00:00', '2026-05-01 18:00:00'] });
});
