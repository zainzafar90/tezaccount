import { expect, it } from 'vitest';
import { compactAmountFontSize, totalFontSize } from './tokens';

it('keeps short amounts prominent and fits long strings with paisa', () => {
  expect(totalFontSize('Rs 31,760', 28)).toBe(28);
  expect(totalFontSize('Rs 1,234,567,890.50', 34)).toBe(22);
  expect(totalFontSize('Rs 89,999,999,999,999.50', 34)).toBe(17);
});

it('shrinks bold summary amounts so two cards fit a 360dp row without clipping', () => {
  expect(compactAmountFontSize('PKR 2,850.00')).toBe(18);
  expect(compactAmountFontSize('PKR 31,760.00')).toBe(16);
  expect(compactAmountFontSize('PKR 1,887,575.00')).toBe(14);
  expect(compactAmountFontSize('PKR 30,937,697.95')).toBe(13);
});
