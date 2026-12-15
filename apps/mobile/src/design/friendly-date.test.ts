import { expect, it } from 'vitest';
import { friendlyDate } from './friendly-date';

it('names today and yesterday', () => {
  expect(friendlyDate('2026-12-15', '2026-12-15')).toBe('Today');
  expect(friendlyDate('2026-12-14', '2026-12-15')).toBe('Yesterday');
  expect(friendlyDate('2026-12-31', '2027-01-01')).toBe('Yesterday');
});

it('drops the year only within the current year', () => {
  expect(friendlyDate('2026-03-05', '2026-12-15')).toBe('5 Mar');
  expect(friendlyDate('2025-11-30', '2026-12-15')).toBe('30 Nov 2025');
  expect(friendlyDate('2027-01-14', '2026-12-15')).toBe('14 Jan 2027');
});

it('leaves unexpected values untouched', () => {
  expect(friendlyDate('soon', '2026-12-15')).toBe('soon');
});
