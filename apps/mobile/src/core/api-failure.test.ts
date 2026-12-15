import { expect, it } from 'vitest';
import { ApiError, isAccessFailure, logFailure, recentFailures, userMessage } from './api-error';

it('explains authorization failures and hides invalid or internal responses', () => {
  const response = (status: number) => new ApiError('Server detail', { status, kind: 'http' });

  expect(userMessage(response(403))).toContain('owner');
  expect(isAccessFailure(response(403))).toBe(true);
  expect(isAccessFailure(response(401))).toBe(true);
  expect(isAccessFailure(response(500))).toBe(false);
  expect(isAccessFailure(null)).toBe(false);
  expect(userMessage(response(401))).toContain('sign in');
  expect(userMessage(response(409))).toBe('Server detail');
  expect(userMessage(response(500))).not.toContain('Server detail');
  expect(userMessage(new Error('private'))).not.toContain('private');
});

it('keeps only bounded diagnostics without response bodies or exceptions', () => {
  for (let i = 0; i < 22; i++) {
    logFailure('Load customers', new Error('confidential'));
  }

  logFailure('Load receipt', new ApiError('confidential', { status: 403, kind: 'http' }));
  expect(recentFailures()).toHaveLength(20);
  expect(recentFailures()[0]).toMatchObject({ action: 'Load receipt', status: 403, kind: 'http' });
  expect(JSON.stringify(recentFailures())).not.toContain('confidential');
});
