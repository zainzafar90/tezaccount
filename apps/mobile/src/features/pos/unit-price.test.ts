import { expect, it } from 'vitest';
import { unitPriceLabel } from './unit-price';

it('labels the original unit price and discount without repricing', () => {
  expect(unitPriceLabel('45000', 0)).toBe('Rs 450 each');
  expect(unitPriceLabel('3180000', 500)).toBe('Rs 31,800 each · 5% off');
  expect(unitPriceLabel('10050', 125)).toBe('Rs 100.50 each · 1.25% off');
});
