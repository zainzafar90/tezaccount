import { beforeEach, describe, expect, it } from 'vitest';
import { ApiHttpError } from './http-client';
import {
  clearAllIdempotencyKeys,
  clearIdempotencyScope,
  createIdempotencyTracker,
  fingerprintOf,
  idempotencyHeaders,
  isDefinitiveRejection,
} from './idempotent-mutation';

let minted = 0;
let branch = 'branch-A';

function tracker(scope = 'test:scope') {
  return createIdempotencyTracker({ scope, mintKey: () => `key-${(minted += 1)}`, getScopeContext: () => branch });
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

beforeEach(() => {
  clearAllIdempotencyKeys();
  minted = 0;
  branch = 'branch-A';
});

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

  it('mints a fresh key after success even for an identical payload', async () => {
    const { keys, fn } = recordingFn(['ok', 'ok']);

    await tracker().run({ amount: '10.00' }, fn);
    await tracker().run({ amount: '10.00' }, fn);

    expect(keys).toEqual(['key-1', 'key-2']);
  });

  it('mints a fresh key when the payload changes after a failure', async () => {
    const { keys, fn } = recordingFn([new ApiHttpError('server', 502), 'ok']);

    await settle(tracker().run({ amount: '10.00' }, fn));
    await tracker().run({ amount: '11.00' }, fn);

    expect(keys).toEqual(['key-1', 'key-2']);
  });

  it.each([400, 404, 409, 422])('mints a fresh key after a first-attempt definitive HTTP %i', async (status) => {
    const { keys, fn } = recordingFn([new ApiHttpError('rejected', status), 'ok']);

    await settle(tracker().run({ amount: '10.00' }, fn));
    await tracker().run({ amount: '10.00' }, fn);

    expect(keys).toEqual(['key-1', 'key-2']);
  });

  it.each([401, 403, 409])('keeps the ambiguous key K through a later HTTP %i', async (status) => {
    const { keys, fn } = recordingFn([new Error('lost response'), new ApiHttpError('auth', status), 'ok']);

    await settle(tracker().run({ amount: '10.00' }, fn));
    await settle(tracker().run({ amount: '10.00' }, fn));
    await tracker().run({ amount: '10.00' }, fn);

    expect(keys).toEqual(['key-1', 'key-1', 'key-1']);
  });

  it('preserves an unresolved key across unmount and remount', async () => {
    const { keys, fn } = recordingFn([new Error('drop'), 'ok']);

    await settle(tracker('banking:transfer').run({ amount: '5.00' }, fn));
    await tracker('banking:transfer').run({ amount: '5.00' }, fn);

    expect(keys).toEqual(['key-1', 'key-1']);
  });

  it('isolates keys per Branch and per scope', async () => {
    const { keys, fn } = recordingFn([new Error('a'), new Error('b'), new Error('c'), 'ok']);

    await settle(tracker('banking:transfer').run({ amount: '5.00' }, fn));
    branch = 'branch-B';
    await settle(tracker('banking:transfer').run({ amount: '5.00' }, fn));
    await settle(tracker('banking:contra').run({ amount: '5.00' }, fn));
    branch = 'branch-A';
    await tracker('banking:transfer').run({ amount: '5.00' }, fn);

    expect(keys).toEqual(['key-1', 'key-2', 'key-3', 'key-1']);
  });

  it('never evicts the first of 40 ambiguous failures', async () => {
    const { keys, fn } = recordingFn(Array.from({ length: 40 }, () => new Error('drop')));

    for (let i = 0; i < 40; i += 1) {
      await settle(tracker().run({ seq: i }, fn));
    }

    await tracker().run({ seq: 0 }, fn);

    expect(keys.at(-1)).toBe('key-1');
  });

  it('clearIdempotencyScope lets depreciation run fresh after registering an asset', async () => {
    const { keys, fn } = recordingFn([new Error('drop'), 'ok', 'ok']);
    const period = { periodYm: '2026-11' };

    await settle(tracker('fixed-assets:depreciation').run(period, fn));
    await settle(tracker('fixed-assets:dispose').run(period, fn));
    clearIdempotencyScope('fixed-assets:depreciation');
    await tracker('fixed-assets:depreciation').run(period, fn);

    expect(keys).toEqual(['key-1', 'key-2', 'key-3']);
  });

  it('passes a caller-supplied idempotencyKey through untouched', async () => {
    const { keys, fn } = recordingFn([new ApiHttpError('server', 500), 'ok']);

    await settle(tracker().run({ amount: '10.00', idempotencyKey: 'caller-key' }, fn));
    await tracker().run({ amount: '10.00', idempotencyKey: 'caller-key' }, fn);

    expect(keys).toEqual(['caller-key', 'caller-key']);
  });

  it('rethrows the original error', async () => {
    const error = new ApiHttpError('server', 500);
    const { fn } = recordingFn([error]);

    await expect(tracker().run({}, fn)).rejects.toBe(error);
  });
});

describe('fingerprintOf', () => {
  it('ignores key order at every depth but keeps array order', () => {
    expect(fingerprintOf({ a: 1, b: { c: 2, d: [{ e: 1, f: 2 }] } })).toBe(fingerprintOf({ b: { d: [{ f: 2, e: 1 }], c: 2 }, a: 1 }));
    expect(fingerprintOf([1, 2])).not.toBe(fingerprintOf([2, 1]));
  });

  it('distinguishes bigint, Date, undefined and their look-alikes', () => {
    const iso = '2026-11-30T00:00:00.000Z';

    expect(fingerprintOf({ amount: 125050n })).not.toBe(fingerprintOf({ amount: '125050' }));
    expect(fingerprintOf({ at: new Date(iso) })).not.toBe(fingerprintOf({ at: iso }));
    expect(fingerprintOf({ a: undefined })).not.toBe(fingerprintOf({}));
  });

  it('distinguishes File, Blob, Map and Set contents', () => {
    const file = (body: string, name: string) => new File([body], name, { type: 'text/csv', lastModified: 1 });
    const sameRef = file('x', 'a.csv');

    expect(fingerprintOf({ f: sameRef })).toBe(fingerprintOf({ f: sameRef }));
    expect(fingerprintOf({ f: file('a', 'a.csv') })).not.toBe(fingerprintOf({ f: file('b', 'a.csv') }));
    expect(fingerprintOf(new Blob(['ab']))).not.toBe(fingerprintOf(new Blob(['abc'])));
    expect(fingerprintOf(new Map([['a', 1]]))).not.toBe(fingerprintOf(new Map([['a', 2]])));
    expect(fingerprintOf(new Set([1, 2]))).toBe(fingerprintOf(new Set([2, 1])));
  });

  it('marks circular references instead of throwing', () => {
    const node: Record<string, unknown> = { id: 'a' };

    node.self = node;

    expect(() => fingerprintOf(node)).not.toThrow();
    expect(fingerprintOf(node)).toContain('Circular');
  });
});

describe('isDefinitiveRejection', () => {
  it('treats only non-retryable 4xx as definitive', () => {
    expect(isDefinitiveRejection(new ApiHttpError('bad', 400))).toBe(true);
    expect(isDefinitiveRejection(new ApiHttpError('timeout', 408))).toBe(false);
    expect(isDefinitiveRejection(new ApiHttpError('busy', 429))).toBe(false);
    expect(isDefinitiveRejection(new ApiHttpError('down', 500))).toBe(false);
    expect(isDefinitiveRejection(new Error('network'))).toBe(false);
  });
});

describe('idempotencyHeaders', () => {
  it('omits the header when no key is given', () => {
    expect(idempotencyHeaders()).toEqual({});
    expect(idempotencyHeaders('k')).toEqual({ 'Idempotency-Key': 'k' });
  });
});
