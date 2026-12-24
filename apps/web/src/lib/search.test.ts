import { expect, it } from 'vitest';
import { nextEnabled } from '@/components/common/app-select';
import { foldText, matchesSearch } from './search';

it('tìm không dấu, không phân biệt hoa thường, theo từng từ', () => {
  expect(foldText('  NM Home  Mỹ Khê ')).toBe('nm home my khe');
  expect(foldText('Đà Nẵng')).toBe('da nang');
  expect(matchesSearch('NM Home Mỹ Khê', 'my khe')).toBe(true);
  expect(matchesSearch('NM Home Mỹ Khê', 'khê nm')).toBe(true);
  expect(matchesSearch('NM Home An Thượng', 'my khe')).toBe(false);
  expect(matchesSearch('Bất kỳ', '   ')).toBe(true);
});

it('bỏ qua mục không chọn được khi di chuyển bằng phím', () => {
  const options = [{ value: 'a', label: 'A', disabled: true }, { value: 'b', label: 'B' }, { value: 'c', label: 'C', disabled: true }];
  expect(nextEnabled(options, 0, 1)).toBe(1);
  expect(nextEnabled(options, 2, 1)).toBe(-1);
  expect(nextEnabled(options, 2, -1)).toBe(1);
});
