import { expect, it } from 'vitest';
import { exactCustomerName } from '../modules/sales/sales-register-filter.helper.js';

it('treats a trailing slash as an exact customer name', () => {
  expect(exactCustomerName('Noori lab/')).toBe('noori lab');
  expect(exactCustomerName('  Noori Lab //  ')).toBe('noori lab');
});

it('keeps ordinary and empty searches as partial matches', () => {
  expect(exactCustomerName('Noori lab')).toBeUndefined();
  expect(exactCustomerName('/')).toBeUndefined();
  expect(exactCustomerName(undefined)).toBeUndefined();
});
