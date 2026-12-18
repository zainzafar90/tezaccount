import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiHttpError } from '../../app/http-client';
import {
  SESSION_HINT_KEY,
  clearBootSession,
  clearSessionShellHint,
  consumeBootSession,
  readSessionShellHint,
  writeSessionShellHint,
} from './session-boot';

function memoryStorage() {
  const map = new Map<string, string>();

  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

beforeEach(() => {
  vi.stubGlobal('window', {});
});

afterEach(() => {
  clearBootSession();
  vi.unstubAllGlobals();
});

describe('session shell hint storage', () => {
  it('stores and reads non-sensitive shell metadata for active workspaces', () => {
    const storage = memoryStorage();

    writeSessionShellHint(
      { authenticated: true, hasOrganization: true, organization: { name: 'Noori Lab', fiscalMode: 'sandbox' } },
      'org-1',
      storage
    );

    expect(readSessionShellHint(storage)).toEqual({
      orgName: 'Noori Lab',
      fiscalMode: 'sandbox',
      scope: 'org-1',
    });
  });

  it('clears the hint on sign-out, missing organization, or explicit clear', () => {
    const storage = memoryStorage();

    writeSessionShellHint(
      { authenticated: true, hasOrganization: true, organization: { name: 'Noori Lab', fiscalMode: 'off' } },
      'org-1',
      storage
    );
    writeSessionShellHint(null, '', storage);
    expect(readSessionShellHint(storage)).toBeNull();

    writeSessionShellHint(
      { authenticated: true, hasOrganization: true, organization: { name: 'Noori Lab' } },
      'org-1',
      storage
    );
    writeSessionShellHint({ authenticated: true, hasOrganization: false, organization: null }, '', storage);
    expect(readSessionShellHint(storage)).toBeNull();

    storage.setItem(SESSION_HINT_KEY, JSON.stringify({ orgName: 'Shop', fiscalMode: 'off' }));
    clearSessionShellHint(storage);
    expect(readSessionShellHint(storage)).toBeNull();
  });

  it('ignores corrupt or blank stored values', () => {
    const storage = memoryStorage();

    storage.setItem(SESSION_HINT_KEY, '{broken');
    expect(readSessionShellHint(storage)).toBeNull();

    storage.setItem(SESSION_HINT_KEY, JSON.stringify({ orgName: '   ' }));
    expect(readSessionShellHint(storage)).toBeNull();
  });
});

describe('consumeBootSession', () => {
  it('returns null when no boot promise exists', () => {
    expect(consumeBootSession()).toBeNull();
  });

  it('consumes a 200 boot session response exactly once', async () => {
    const payload = { authenticated: true, hasOrganization: true, organization: { id: 'org-1', name: 'Noori Lab' } };

    window.__tzSessionBoot = Promise.resolve(Response.json(payload));

    const first = consumeBootSession<typeof payload>();

    expect(first).not.toBeNull();
    expect(await first).toEqual(payload);
    expect(consumeBootSession()).toBeNull();
  });

  it('maps 401 boot response to null', async () => {
    window.__tzSessionBoot = Promise.resolve(new Response('Unauthorized', { status: 401 }));

    const result = await consumeBootSession();

    expect(result).toBeNull();
  });

  it('wraps network failures and HTTP errors as ApiHttpError', async () => {
    window.__tzSessionBoot = Promise.reject(new TypeError('Failed to fetch'));
    await expect(consumeBootSession()).rejects.toBeInstanceOf(ApiHttpError);

    window.__tzSessionBoot = Promise.resolve(new Response(JSON.stringify({ error: 'Server down' }), { status: 503 }));
    await expect(consumeBootSession()).rejects.toMatchObject({ status: 503, message: 'Server down' });
  });

  it('honors AbortSignal and clearBootSession', async () => {
    const controller = new AbortController();

    controller.abort();
    window.__tzSessionBoot = Promise.resolve(Response.json({ ok: true }));
    await expect(consumeBootSession(controller.signal)).rejects.toMatchObject({ name: 'AbortError' });

    clearBootSession();
    expect(consumeBootSession()).toBeNull();
  });
});
