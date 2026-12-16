import { afterEach, expect, it } from 'vitest';
import { bindIsolatedDemo, demoHeaders } from './isolated-demo';

afterEach(() => {
  bindIsolatedDemo(false);
});

it('marks tenant writes in an isolated demo shop', () => {
  bindIsolatedDemo(true);

  expect(demoHeaders('/api/sales/tranches', 'POST')).toEqual({ 'X-TezAccount-Demo': '1' });
  expect(demoHeaders('/api/masters/customers/1?x=1', 'PATCH')).toEqual({ 'X-TezAccount-Demo': '1' });
});

it('leaves reads, sign-in and real shops unmarked', () => {
  bindIsolatedDemo(true);

  expect(demoHeaders('/api/sales/receipts', 'GET')).toEqual({});
  expect(demoHeaders('/api/auth/sign-out', 'POST')).toEqual({});
  expect(demoHeaders('/api/onboarding/organization', 'POST')).toEqual({});

  bindIsolatedDemo(false);

  expect(demoHeaders('/api/sales/tranches', 'POST')).toEqual({});
});
