import { expect, it } from 'vitest';
import { compactAmountFontSize, totalFontSize } from './tokens';

it('keeps short amounts prominent and fits long strings with paisa', () => {
  expect(totalFontSize('Rs 31,760', 28)).toBe(28);
  expect(totalFontSize('Rs 1,234,567,890.50', 34)).toBe(22);
  expect(totalFontSize('Rs 89,999,999,999,999.50', 34)).toBe(17);
});

it('shrinks summary amounts so two cards fit a 360dp row', () => {
  expect(compactAmountFontSize('PKR 31,760.00')).toBe(17);
  expect(compactAmountFontSize('PKR 115,100.00')).toBe(15);
  expect(compactAmountFontSize('PKR 1,151,000.00')).toBe(13);
});
