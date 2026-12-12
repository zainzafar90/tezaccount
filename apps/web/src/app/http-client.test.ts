import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { bindApiWorkspace, fetchWithNetworkError, isActiveWorkspace, requestJson } from './http-client';

const origin = 'https://shop.example.test';
const marker = 'X-TezAccount-Demo';
const send = vi.fn<typeof fetch>();

function headers() {
  return new Headers(send.mock.lastCall?.[1]?.headers);
}

beforeEach(() => {
  vi.stubGlobal('window', { location: { origin } });
  vi.stubGlobal('fetch', send);
  send.mockImplementation(async () => Response.json({ ok: true }));
  bindApiWorkspace('shop:isolated-demo', true);
});

afterEach(() => {
  bindApiWorkspace('', false);
  send.mockReset();
  vi.unstubAllGlobals();
});

it.each(['POST', 'PATCH', 'PUT', 'DELETE'])('marks isolated %s requests and preserves the Branch and idempotency key', async method => {
  await requestJson('/api/masters/products', { method, branchId: 'chosen', headers: { 'Idempotency-Key': 'one' } });

  expect(headers().get(marker)).toBe('1');
  expect(headers().get('X-Branch-Id')).toBe('chosen');
  expect(headers().get('Idempotency-Key')).toBe('one');
});

it('marks local report POSTs even without an active Branch and clears the marker when leaving the demo', async () => {
  await fetchWithNetworkError(new URL('/api/reports/export', origin), { method: 'POST', branchId: null });
  expect(headers().get(marker)).toBe('1');
  bindApiWorkspace('shop', false);
  expect(isActiveWorkspace('shop:isolated-demo')).toBe(false);
  await requestJson('/api/pos/checkout', { method: 'POST' });
  expect(headers().has(marker)).toBe(false);
});

it.each([
  ['GET', '/api/sales/invoices/id/pdf'],
  ['POST', '/api/auth/sign-out'],
  ['POST', '/api/session/active-organization'],
  ['POST', '/api/onboarding/organization'],
  ['POST', '/api/public/client-events'],
  ['POST', 'https://other.example.test/api/reports/export'],
])('does not send the marker on %s %s', async (method, path) => {
  await fetchWithNetworkError(path, { method });

  expect(headers().has(marker)).toBe(false);
});
