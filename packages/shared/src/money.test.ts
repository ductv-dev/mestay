import { describe, expect, it } from 'vitest';
import { parseMoneyInput } from './money';

describe('parseMoneyInput', () => {
  it.each([
    ['2tr5', 2_500_000],
    ['2tr', 2_000_000],
    ['1tr250', 1_250_000],
    ['1tr05', 1_050_000],
    ['2,5tr', 2_500_000],
    ['2.5 triệu', 2_500_000],
    ['3 trieu', 3_000_000],
    ['850k', 850_000],
    ['1k5', 1_500],
    ['850 nghìn', 850_000],
    ['1.500.000', 1_500_000],
    ['1,500,000', 1_500_000],
    ['1500000', 1_500_000],
    ['1.500.000đ', 1_500_000],
    ['0', 0],
  ])('%s → %d', (input, expected) => {
    expect(parseMoneyInput(input)).toBe(expected);
  });

  it.each(['', 'abc', '2.5tr5', '1.50', '2tr5000000', '-100'])('không hiểu "%s"', (input) => {
    expect(parseMoneyInput(input)).toBeNull();
  });
});
