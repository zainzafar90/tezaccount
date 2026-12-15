import { expect, it } from 'vitest';
import { queryKeys } from './query-keys';

it('groups filtered registers under one invalidation prefix per session', () => {
  const key = queryKeys.salesRegister('a', 'customers', 'name');

  expect(key.slice(0, 2)).toEqual(queryKeys.sales('a'));
  expect(key.slice(0, 2)).not.toEqual(queryKeys.sales('b'));
  expect(key).not.toEqual(queryKeys.salesRegister('a', 'customers', 'phone'));
  expect(queryKeys.register('a', 'bills').slice(0, 2)).not.toEqual(queryKeys.sales('a'));
});
