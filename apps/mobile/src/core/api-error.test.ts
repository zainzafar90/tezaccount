import { describe, expect, it } from 'vitest';
import { ApiError, apiErrorFromResponse, isTransientFailure, toApiError } from './api-error';

describe('apiErrorFromResponse', () => {
  it('reads string errors and API codes', () => {
    const error = apiErrorFromResponse(JSON.stringify({ error: 'Stock is too low', code: 'INSUFFICIENT_STOCK' }), 409);

    expect(error.message).toBe('Stock is too low');
    expect(error.apiCode).toBe('INSUFFICIENT_STOCK');
    expect(error.status).toBe(409);
  });

  it('reads nested and Better Auth style messages', () => {
    expect(apiErrorFromResponse(JSON.stringify({ error: { message: 'Bad input' } }), 400).message).toBe('Bad input');
    expect(apiErrorFromResponse(JSON.stringify({ code: 'INVALID_EMAIL_OR_PASSWORD', message: 'Invalid email or password' }), 401).message)
      .toBe('Invalid email or password');
  });

  it('falls back when the body is not JSON or not an object', () => {
    expect(apiErrorFromResponse('<html>', 502).message).toBe('Request failed (502)');
    expect(apiErrorFromResponse('null', 500).apiCode).toBeNull();
  });
});

describe('failure classification', () => {
  it('treats network, timeout, bad responses, 408, 429 and 5xx as transient', () => {
    const abort = new Error('aborted');

    abort.name = 'AbortError';
    expect(isTransientFailure(toApiError(abort))).toBe(true);
    expect(isTransientFailure(toApiError(new TypeError('Network request failed')))).toBe(true);
    expect(isTransientFailure(new ApiError('x', { status: 200, kind: 'invalid_response' }))).toBe(true);
    expect(isTransientFailure(new ApiError('x', { status: 429, kind: 'http' }))).toBe(true);
    expect(isTransientFailure(new ApiError('x', { status: 503, kind: 'http' }))).toBe(true);
  });

  it('treats other client errors and unknown values as permanent', () => {
    expect(isTransientFailure(new ApiError('x', { status: 400, kind: 'http' }))).toBe(false);
    expect(isTransientFailure(new ApiError('x', { status: 403, kind: 'http' }))).toBe(false);
    expect(isTransientFailure('boom')).toBe(false);
  });
});
