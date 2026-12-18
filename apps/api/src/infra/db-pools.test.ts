import { describe, expect, it, vi } from 'vitest';
import { createPgPool } from '@tezaccount/db';
import { createClientErrorRoutes } from './client-error.routes.js';
import { acquireVerifiedReviewDb } from './review-database.js';
import { createReviewDatabaseProvider, type ReviewDatabaseClient } from './review-database-pool.js';

const ORG_1 = '11111111-1111-4111-8111-111111111111';
const ORG_2 = '22222222-2222-4222-8222-222222222222';
const ORG_3 = '33333333-3333-4333-8333-333333333333';

describe('database pool safety and bounded review pools', () => {
  it('handles idle pg pool errors without crashing and honors custom max size', async () => {
    const errors: string[] = [];
    const pool = createPgPool('postgresql://user:pass@127.0.0.1:5432/test_db', {
      max: 6,
      onError: (err) => errors.push(err.message),
    });

    expect(pool.options.max).toBe(6);
    expect(pool.listenerCount('error')).toBeGreaterThanOrEqual(1);
    pool.emit('error', new Error('simulated idle reset'));
    expect(errors).toEqual(['simulated idle reset']);
    await pool.end();
  });

  it('evicts least-recently-used and idle review pools and drains them on close', async () => {
    let clock = 1_000;
    const ended: string[] = [];
    const opened: string[] = [];

    const provider = createReviewDatabaseProvider('postgresql://user:pass@127.0.0.1:5432/base', {
      maxPools: 2,
      idleEvictMs: 5_000,
      now: () => clock,
      open: (_url, orgId) => {
        opened.push(orgId);
        const db = {} as ReviewDatabaseClient;

        return {
          db,
          pool: {
            end: async () => {
              ended.push(orgId);
            },
          },
        };
      },
    });

    const db1 = provider(ORG_1);
    const db2 = provider(ORG_2);

    expect(provider(ORG_1)).toBe(db1);
    expect(opened).toEqual([ORG_1, ORG_2]);

    /* ORG_1 was refreshed so ORG_2 is LRU */
    provider(ORG_3);
    expect(ended).toEqual([ORG_2]);
    expect(db2).not.toBe(db1);

    clock += 6_000;
    provider(ORG_2);
    expect(ended).toEqual([ORG_2, ORG_1, ORG_3]);

    await provider.close?.();
    expect(ended).toEqual([ORG_2, ORG_1, ORG_3, ORG_2]);
  });

  it('rejects oversized /api/public/client-errors payloads with 413 while accepting multibyte schema-valid payloads', async () => {
    const app = createClientErrorRoutes();
    const okRes = await app.request('/api/public/client-errors', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ source: 'window_error', message: 'خ'.repeat(500), stack: 'ک'.repeat(3500), componentStack: 'م'.repeat(1800) }),
    });
    const bigRes = await app.request('/api/public/client-errors', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ source: 'window_error', message: 'x'.repeat(40_000) }),
    });

    expect(okRes.status).toBe(202);
    expect(bigRes.status).toBe(413);
  });

  it('sweeps idle pools via background timer without keeping process alive', async () => {
    vi.useFakeTimers();

    try {
      let clock = 10_000;
      const ended: string[] = [];
      const provider = createReviewDatabaseProvider('postgresql://user:pass@127.0.0.1:5432/base', {
        maxPools: 4,
        idleEvictMs: 2_000,
        now: () => clock,
        open: (_url, orgId) => ({
          db: {} as ReviewDatabaseClient,
          pool: {
            end: async () => {
              ended.push(orgId);
            },
          },
        }),
      });

      provider(ORG_1);
      clock += 2_500;
      vi.advanceTimersByTime(2_500);
      expect(ended).toEqual([ORG_1]);
      await provider.close?.();
    } finally {
      vi.useRealTimers();
    }
  });

  it('reuses active pools, enforces strict capacity with 503 backpressure, and evicts once released', async () => {
    let clock = 1_000;
    const opened: string[] = [];
    const ended: string[] = [];
    const provider = createReviewDatabaseProvider('postgresql://user:pass@127.0.0.1:5432/base', {
      maxPools: 1,
      idleEvictMs: 2_000,
      now: () => clock,
      open: (_url, orgId) => {
        opened.push(orgId);

        return {
          db: {} as ReviewDatabaseClient,
          pool: {
            end: async () => {
              ended.push(orgId);
            },
          },
        };
      },
    });

    const lease1a = provider.acquire?.(ORG_1);
    const lease1b = provider.acquire?.(ORG_1);

    expect(lease1a?.db).toBe(lease1b?.db);
    expect(opened).toEqual([ORG_1]);

    clock += 5_000;
    expect(() => provider.acquire?.(ORG_2)).toThrow(/busy/i);
    expect(opened).toEqual([ORG_1]);
    expect(ended).toEqual([]);

    lease1a?.release();
    expect(() => provider.acquire?.(ORG_2)).toThrow(/busy/i);

    lease1b?.release();
    lease1b?.release();

    const lease2 = provider.acquire?.(ORG_2);

    expect(ended).toEqual([ORG_1]);
    expect(opened).toEqual([ORG_1, ORG_2]);

    lease2?.release();
    await provider.close?.();
    expect(ended).toEqual([ORG_1, ORG_2]);
  });

  it('evicts the longest-idle pool after overlapping releases and preserves REVIEW_BUSY', async () => {
    let clock = 1_000;
    const ended: string[] = [];
    const provider = createReviewDatabaseProvider('postgresql://user:pass@127.0.0.1:5432/base', {
      maxPools: 2,
      idleEvictMs: 60_000,
      now: () => clock,
      open: (_url, orgId) => ({
        db: {} as ReviewDatabaseClient,
        pool: {
          end: async () => {
            ended.push(orgId);
          },
        },
      }),
    });

    const leaseA = provider.acquire?.(ORG_1);

    clock += 100;
    const leaseB = provider.acquire?.(ORG_2);

    await expect(acquireVerifiedReviewDb(provider, ORG_3, ORG_3, '2026-12-01')).rejects.toMatchObject({
      statusCode: 503,
      code: 'REVIEW_BUSY',
    });

    clock += 100;
    leaseB?.release();
    clock += 100;
    leaseA?.release();

    const leaseC = provider.acquire?.(ORG_3);

    expect(ended).toEqual([ORG_2]);
    leaseC?.release();
    await provider.close?.();
  });
});
