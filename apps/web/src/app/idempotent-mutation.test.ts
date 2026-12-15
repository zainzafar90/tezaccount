import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiHttpError } from './http-client';
import { clearAllIdempotencyKeys, clearIdempotencyScope, createIdempotencyTracker, fingerprintOf, idempotencyHeaders, isDefinitiveRejection } from './idempotent-mutation';

let minted = 0;
let branch = 'branch-A';
let clock = 1_000_000;

function tracker(scope = 'test:scope', ttlMs?: number) {
  return createIdempotencyTracker({ scope, mintKey: () => `key-${(minted += 1)}`, getScopeContext: () => branch, now: () => clock, ttlMs });
}

function recordingFn(outcomes: Array<'ok' | Error>) {
  const keys: string[] = [];

  async function fn(_variables: unknown, key: string) {
    keys.push(key);
    const outcome = outcomes.shift() ?? 'ok';

    if (outcome instanceof Error) {
      throw outcome;
    }

    return outcome;
  }

  return { keys, fn };
}

async function settle(promise: Promise<unknown>) {
  await promise.catch(() => undefined);
}

function memoryStorage(): Storage {
  const map = new Map<string, string>();

  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k) => map.get(k) ?? null,
    key: (i) => Array.from(map.keys())[i] ?? null,
    removeItem: (k) => void map.delete(k),
    setItem: (k, v) => void map.set(k, String(v)),
  };
}

beforeEach(() => {
  vi.stubGlobal('sessionStorage', memoryStorage());
  clearAllIdempotencyKeys();
  minted = 0;
  branch = 'branch-A';
  clock = 1_000_000;
});

afterEach(() => vi.unstubAllGlobals());

describe('createIdempotencyTracker', () => {
  it.each([new ApiHttpError('offline', 0), new ApiHttpError('down', 500), new ApiHttpError('slow', 408), new ApiHttpError('busy', 429), new Error('timeout')])(
    'reuses the key after ambiguous failure %s',
    async (error) => {
      const { keys, fn } = recordingFn([error, 'ok']);

      await settle(tracker().run({ amount: '10.00', memo: 'x' }, fn));
      await tracker().run({ memo: 'x', amount: '10.00' }, fn);
      expect(keys).toEqual(['key-1', 'key-1']);
    }
  );

  it('mints a fresh key after success, payload change, or first-attempt definitive 4xx', async () => {
    const { keys, fn } = recordingFn(['ok', 'ok', new ApiHttpError('bad', 400), 'ok', new ApiHttpError('server', 502), 'ok']);

    await tracker().run({ amount: '10.00' }, fn);
    await tracker().run({ amount: '10.00' }, fn);
    await settle(tracker().run({ amount: '10.00' }, fn));
    await tracker().run({ amount: '10.00' }, fn);
    await settle(tracker().run({ amount: '10.00' }, fn));
    await tracker().run({ amount: '11.00' }, fn);
    expect(keys).toEqual(['key-1', 'key-2', 'key-3', 'key-4', 'key-5', 'key-6']);
  });

  it.each([401, 403, 409])('keeps the ambiguous key K through a later HTTP %i', async (status) => {
    const { keys, fn } = recordingFn([new Error('lost response'), new ApiHttpError('auth', status), 'ok']);

    await settle(tracker().run({ amount: '10.00' }, fn));
    await settle(tracker().run({ amount: '10.00' }, fn));
    await tracker().run({ amount: '10.00' }, fn);
    expect(keys).toEqual(['key-1', 'key-1', 'key-1']);
  });

  it('clears stale ambiguous A after distinct B succeeds (A -> B -> A) while preserving in-flight A', async () => {
    const { keys, fn } = recordingFn([new Error('lost A'), 'ok', 'ok']);

    await settle(tracker('banking:voucher').run({ amount: '100' }, fn));
    await tracker('banking:voucher').run({ amount: '200' }, fn);
    await tracker('banking:voucher').run({ amount: '100' }, fn);
    expect(keys).toEqual(['key-1', 'key-2', 'key-3']);

    let failA!: (err: Error) => void;
    const seen: string[] = [];
    const inflightA = tracker('banking:voucher').run({ amount: '50' }, (_v, k) => {
      seen.push(k);

      return new Promise((_, reject) => {
        failA = reject;
      });
    });

    await tracker('banking:voucher').run({ amount: '75' }, async (_v, k) => {
      seen.push(k);

      return 'ok';
    });
    failA(new Error('lost while concurrent'));
    await settle(inflightA);
    await tracker('banking:voucher').run({ amount: '50' }, async (_v, k) => {
      seen.push(k);

      return 'ok';
    });
    expect(seen).toEqual(['key-4', 'key-5', 'key-4']);
  });

  it('expires idle ambiguous keys after TTL', async () => {
    const { keys, fn } = recordingFn([new Error('lost'), 'ok']);

    await settle(tracker('banking:voucher', 60_000).run({ amount: '100' }, fn));
    clock += 60_001;
    await tracker('banking:voucher', 60_000).run({ amount: '100' }, fn);
    expect(keys).toEqual(['key-1', 'key-2']);
  });

  it('persists unresolved keys across a full module reload via sessionStorage', async () => {
    const { keys, fn } = recordingFn([new Error('lost response'), 'ok']);

    await settle(tracker('banking:voucher').run({ amount: '100' }, fn));
    vi.resetModules();
    const reloaded = await import('./idempotent-mutation');
    const nextTracker = reloaded.createIdempotencyTracker({
      scope: 'banking:voucher', mintKey: () => `key-${(minted += 1)}`, getScopeContext: () => branch, now: () => clock,
    });

    await nextTracker.run({ amount: '100' }, fn);
    expect(keys).toEqual(['key-1', 'key-1']);
  });

  it('isolates keys per Branch and scope and never evicts 40 ambiguous failures', async () => {
    const { keys, fn } = recordingFn([new Error('a'), new Error('b'), new Error('c'), 'ok']);

    await settle(tracker('banking:transfer').run({ amount: '5.00' }, fn));
    branch = 'branch-B';
    await settle(tracker('banking:transfer').run({ amount: '5.00' }, fn));
    await settle(tracker('banking:contra').run({ amount: '5.00' }, fn));
    branch = 'branch-A';
    await tracker('banking:transfer').run({ amount: '5.00' }, fn);
    expect(keys).toEqual(['key-1', 'key-2', 'key-3', 'key-1']);

    const many = recordingFn(Array.from({ length: 40 }, () => new Error('drop')));

    for (let i = 0; i < 40; i += 1) {
      await settle(tracker().run({ seq: i }, many.fn));
    }

    await tracker().run({ seq: 0 }, many.fn);
    expect(many.keys.at(-1)).toBe('key-4');
  });

  it('clearIdempotencyScope clears only target scope and passes explicit key through', async () => {
    const { keys, fn } = recordingFn([new Error('drop'), new Error('drop'), 'ok', 'ok']);
    const period = { periodYm: '2026-11' };

    await settle(tracker('fixed-assets:depreciation').run(period, fn));
    await settle(tracker('fixed-assets:dispose').run(period, fn));
    clearIdempotencyScope('fixed-assets:depreciation');
    await tracker('fixed-assets:depreciation').run(period, fn);
    await tracker('fixed-assets:dispose').run(period, fn);
    expect(keys).toEqual(['key-1', 'key-2', 'key-3', 'key-2']);

    const explicit = recordingFn([new ApiHttpError('server', 500), 'ok']);

    await settle(tracker().run({ amount: '10.00', idempotencyKey: 'caller-key' }, explicit.fn));
    await tracker().run({ amount: '10.00', idempotencyKey: 'caller-key' }, explicit.fn);
    expect(explicit.keys).toEqual(['caller-key', 'caller-key']);
  });
});

describe('fingerprintOf, isDefinitiveRejection, and idempotencyHeaders', () => {
  it('normalizes objects, preserves arrays, and distinguishes types', () => {
    const iso = '2026-11-30T00:00:00.000Z';
    const file = (body: string, name: string) => new File([body], name, { type: 'text/csv', lastModified: 1 });
    const sameRef = file('x', 'a.csv');
    const node: Record<string, unknown> = { id: 'a' };

    node.self = node;

    expect(fingerprintOf({ a: 1, b: { c: 2, d: [{ e: 1, f: 2 }] } })).toBe(fingerprintOf({ b: { d: [{ f: 2, e: 1 }], c: 2 }, a: 1 }));
    expect(fingerprintOf([1, 2])).not.toBe(fingerprintOf([2, 1]));
    expect(fingerprintOf({ amount: 125050n })).not.toBe(fingerprintOf({ amount: '125050' }));
    expect(fingerprintOf({ at: new Date(iso) })).not.toBe(fingerprintOf({ at: iso }));
    expect(fingerprintOf({ a: undefined })).not.toBe(fingerprintOf({}));
    expect(fingerprintOf({ f: sameRef })).toBe(fingerprintOf({ f: sameRef }));
    expect(fingerprintOf({ f: file('a', 'a.csv') })).not.toBe(fingerprintOf({ f: file('b', 'a.csv') }));
    expect(fingerprintOf(new Blob(['ab']))).not.toBe(fingerprintOf(new Blob(['abc'])));
    expect(fingerprintOf(new Map([['a', 1]]))).not.toBe(fingerprintOf(new Map([['a', 2]])));
    expect(fingerprintOf(new Set([1, 2]))).toBe(fingerprintOf(new Set([2, 1])));
    expect(fingerprintOf(node)).toContain('Circular');
  });

  it('classifies definitive 4xx and formats headers', () => {
    expect(isDefinitiveRejection(new ApiHttpError('bad', 400))).toBe(true);
    expect(isDefinitiveRejection(new ApiHttpError('timeout', 408))).toBe(false);
    expect(isDefinitiveRejection(new ApiHttpError('busy', 429))).toBe(false);
    expect(isDefinitiveRejection(new ApiHttpError('down', 500))).toBe(false);
    expect(isDefinitiveRejection(new Error('network'))).toBe(false);
    expect(idempotencyHeaders()).toEqual({});
    expect(idempotencyHeaders('k')).toEqual({ 'Idempotency-Key': 'k' });
  });
});
