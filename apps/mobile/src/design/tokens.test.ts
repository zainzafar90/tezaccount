import { expect, it } from 'vitest';
import { totalFontSize } from './tokens';

it('keeps short amounts prominent and fits long strings with paisa', () => {
  expect(totalFontSize('Rs 31,760', 28)).toBe(28);
  expect(totalFontSize('Rs 1,234,567,890.50', 34)).toBe(22);
  expect(totalFontSize('Rs 89,999,999,999,999.50', 34)).toBe(17);
});
