import { expect, it } from 'vitest';
import { businessDate } from './business-date';

it('uses the same midnight as the API regardless of device time zone', () => {
  expect(businessDate(new Date('2026-03-30T18:59:59Z'))).toBe('2026-03-30');
  expect(businessDate(new Date('2026-03-30T19:00:00Z'))).toBe('2026-03-31');
});
