import { expect, it } from 'vitest';
import { compareValues } from './table-sort';

it('xếp số phòng theo thứ tự tự nhiên và luôn đặt dữ liệu trống ở cuối', () => {
  const rows = ['P10', null, 'P2', 'P1'];
  expect([...rows].sort((a, b) => compareValues(a, b, false))).toEqual(['P1', 'P2', 'P10', null]);
  expect([...rows].sort((a, b) => compareValues(a, b, true))).toEqual(['P10', 'P2', 'P1', null]);
  expect(compareValues(10_000, 900, false)).toBeGreaterThan(0);
  expect(compareValues('2026-12-01', '2027-01-01', true)).toBeGreaterThan(0);
});
