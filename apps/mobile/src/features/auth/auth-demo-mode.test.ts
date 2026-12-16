import { afterEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { requestJson } from '../../core/http-client';
import { loadSession } from './auth.api';

vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: { apiUrl: 'https://shop.example' } } } }));
vi.mock('../../core/auth-token-store', () => ({ readSessionToken: async () => 'fixture', clearSessionToken: vi.fn() }));
vi.mock('../../core/json-file-store', () => ({ writeJsonFile: vi.fn(), readJsonFile: vi.fn(), deleteJsonFile: vi.fn() }));

const session = (isolatedDemo: boolean) => ({
  authenticated: true,
  hasOrganization: true,
  user: { id: 'u1', email: 'a@shop.example', name: 'A' },
  organization: { id: '0f8fad5b-d9cb-469f-a165-70867728950e', name: 'Demo', baseCurrency: 'PKR', ...(isolatedDemo ? { isolatedDemo } : {}) },
  actorRole: 'owner',
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function postAfterSession(isolatedDemo: boolean) {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json(session(isolatedDemo)))
    .mockResolvedValueOnce(Response.json({ ok: true }));

  vi.stubGlobal('fetch', fetcher);
  await loadSession();
  await requestJson('/api/sales/tranches', z.object({ ok: z.boolean() }), { method: 'POST', body: {} });

  return fetcher.mock.calls[1]?.[1]?.headers;
}

it('marks saves as demo after loading a demo shop session', async () => {
  expect(await postAfterSession(true)).toMatchObject({ 'X-TezAccount-Demo': '1' });
});

it('drops the marker when the session is a real shop', async () => {
  expect(await postAfterSession(false)).not.toHaveProperty('X-TezAccount-Demo');
});
