import { expect, it, vi } from 'vitest';
import { formRequestKeys } from './use-request-key';

vi.mock('expo-crypto', () => ({ randomUUID: () => crypto.randomUUID() }));

it('retries one validated payload with the same key, isolating edits and independent forms', () => {
  const key = formRequestKeys();
  const draft = { amountMinor: '101', paymentMode: 'cash' };
  const original = key(draft);

  expect(original).toBeTruthy();
  expect(key({ ...draft })).toBe(original);
  expect(key({ ...draft, amountMinor: '102' })).not.toBe(original);
  expect(key(draft)).toBe(original);
  expect(formRequestKeys()(draft)).not.toBe(original);
});
