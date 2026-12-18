import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { requestJson } from '../../core/http-client';
import { queryKeys } from '../../core/query-keys';
import { loadSession, readCachedSession } from './auth.api';
import { toSessionState } from './session.types';
import { didSessionScopeChange, fetchVerifiedSession } from './use-session';

const ORG_A = '0f8fad5b-d9cb-469f-a165-70867728950e';
const ORG_B = '1f8fad5b-d9cb-469f-a165-70867728950e';

const mocks = vi.hoisted(() => ({
  readSessionToken: vi.fn<() => Promise<string | null>>(async () => 'token-1'),
  clearSessionToken: vi.fn<() => Promise<void>>(async () => undefined),
  readJsonFile: vi.fn(),
  writeJsonFile: vi.fn(),
  deleteJsonFile: vi.fn(),
}));

vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: { apiUrl: 'https://shop.example' } } } }));
vi.mock('../../core/auth-token-store', () => ({
  readSessionToken: mocks.readSessionToken,
  clearSessionToken: mocks.clearSessionToken,
}));
vi.mock('../../core/json-file-store', () => ({
  readJsonFile: mocks.readJsonFile,
  writeJsonFile: mocks.writeJsonFile,
  deleteJsonFile: mocks.deleteJsonFile,
}));

function makeSession(overrides: { orgId?: string; isolatedDemo?: boolean; reviewAsOf?: string; authenticated?: boolean; hasOrg?: boolean } = {}) {
  const hasOrg = overrides.hasOrg ?? true;

  return {
    authenticated: overrides.authenticated ?? true,
    hasOrganization: hasOrg,
    user: { id: 'user-1', email: 'owner@shop.example', name: 'Owner' },
    organization: hasOrg ? {
      id: overrides.orgId ?? ORG_A,
      name: 'Noori Lab',
      baseCurrency: 'PKR',
      ...(overrides.isolatedDemo ? { isolatedDemo: true } : {}),
      ...(overrides.reviewAsOf ? { reviewAsOf: overrides.reviewAsOf } : {}),
    } : null,
    actorRole: 'owner' as const,
    isOrgAdmin: true,
    canViewCost: true,
    permissions: {},
  };
}

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  mocks.readSessionToken.mockResolvedValue('token-1');
  mocks.readJsonFile.mockReturnValue({ status: 'missing' });
});

describe('readCachedSession', () => {
  it('returns ready state synchronously and binds isolated demo header', async () => {
    mocks.readJsonFile.mockReturnValue({ status: 'ok', value: makeSession({ isolatedDemo: true }) });
    const cached = readCachedSession();

    expect(cached?.status).toBe('ready');

    const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ ok: true }));

    vi.stubGlobal('fetch', fetcher);
    await requestJson('/api/sales/tranches', z.object({ ok: z.boolean() }), { method: 'POST', body: {} });
    expect(fetcher.mock.calls[0]?.[1]?.headers).toMatchObject({ 'X-TezAccount-Demo': '1' });
  });

  it('returns undefined for missing, unauthenticated, or org-less cached files', () => {
    mocks.readJsonFile.mockReturnValue({ status: 'missing' });
    expect(readCachedSession()).toBeUndefined();

    mocks.readJsonFile.mockReturnValue({ status: 'ok', value: makeSession({ hasOrg: false }) });
    expect(readCachedSession()).toBeUndefined();

    mocks.readJsonFile.mockReturnValue({ status: 'ok', value: makeSession({ authenticated: false }) });
    expect(readCachedSession()).toBeUndefined();
  });
});

describe('loadSession token cleanup', () => {
  it('deletes orphaned session.json when secure token is absent', async () => {
    mocks.readSessionToken.mockResolvedValue(null);
    const state = await loadSession();

    expect(state).toEqual({ status: 'signed_out' });
    expect(mocks.deleteJsonFile).toHaveBeenCalledWith('session.json');
  });
});

describe('fetchVerifiedSession cache isolation', () => {
  it('keeps cached register queries when live session matches cached scope', async () => {
    const client = new QueryClient();
    const initial = makeSession();

    mocks.readJsonFile.mockReturnValue({ status: 'ok', value: initial });
    client.setQueryData(queryKeys.session, readCachedSession());
    client.setQueryData(queryKeys.salesRegister('s1', 'dashboard', '2026-12-17'), { ok: true });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(initial)));

    const next = await fetchVerifiedSession(client);

    expect(next.status).toBe('ready');
    expect(client.getQueryData(queryKeys.salesRegister('s1', 'dashboard', '2026-12-17'))).toEqual({ ok: true });
    client.clear();
  });

  it('removes non-session queries when session signs out or changes review/org scope', async () => {
    const client = new QueryClient();
    const initial = makeSession();

    mocks.readJsonFile.mockReturnValue({ status: 'ok', value: initial });
    const cached = readCachedSession();

    client.setQueryData(queryKeys.session, cached);
    client.setQueryData(queryKeys.salesRegister('s1', 'invoices', {}), { items: [1] });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('Unauthorized', { status: 401 })));

    const next = await fetchVerifiedSession(client);

    expect(next).toEqual({ status: 'signed_out' });
    expect(client.getQueryData(queryKeys.salesRegister('s1', 'invoices', {}))).toBeUndefined();
    expect(didSessionScopeChange(cached, toSessionState(makeSession({ reviewAsOf: '2026-12-11' }), false))).toBe(true);
    expect(didSessionScopeChange(cached, toSessionState(makeSession({ orgId: ORG_B }), false))).toBe(true);
    client.clear();
  });
});
