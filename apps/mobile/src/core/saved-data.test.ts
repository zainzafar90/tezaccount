import { expect, it } from 'vitest';
import { ApiError } from './api-error';
import { savedData } from './saved-data';

it('keeps saved data through network and server failures', () => {
  expect(savedData([1], new ApiError('Offline', { status: 0, kind: 'network' }))).toEqual([1]);
  expect(savedData([1], new ApiError('Down', { kind: 'http', status: 503 }))).toEqual([1]);
  expect(savedData([1], null)).toEqual([1]);
});

it.each([401, 403])('hides saved data once access is lost with HTTP %s', (status) => {
  expect(savedData([1], new ApiError('Denied', { kind: 'http', status }))).toBeUndefined();
});
