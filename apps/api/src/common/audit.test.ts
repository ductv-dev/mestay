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
