import { expect, it } from 'vitest';
import { unitPriceLabel } from './unit-price';

it('labels the original unit price and discount without repricing', () => {
  expect(unitPriceLabel('45000', 0)).toBe('PKR 450.00 each');
  expect(unitPriceLabel('3180000', 500)).toBe('PKR 31,800.00 each · 5% off');
  expect(unitPriceLabel('10050', 125)).toBe('PKR 100.50 each · 1.25% off');
});
