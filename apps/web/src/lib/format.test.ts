import { expect, it } from 'vitest';
import { formatTimeRange } from './format';

it('ghi khung giờ của lượt thuê giờ, đánh dấu hôm sau', () => {
  expect(formatTimeRange('2027-01-10T14:00', '2027-01-10T17:00')).toBe('14:00–17:00');
  expect(formatTimeRange('2027-01-10T21:00', '2027-01-11T12:00')).toBe('21:00–12:00 hôm sau');
  expect(formatTimeRange('2027-01-10T14:00', '2027-01-10T17:00', true)).toBe('14:00–17:00 · 10/01');
});
