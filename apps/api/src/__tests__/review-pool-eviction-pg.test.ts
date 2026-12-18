import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { describe, expect, it, vi } from 'vitest';
import * as schema from '@tezaccount/db';
import { createPgPool } from '@tezaccount/db';
import { loadApiConfig } from '../config/env.js';
import { createReviewDatabaseProvider } from '../infra/review-database-pool.js';

const runPg = process.env.RUN_PG_TESTS === '1';
const ORG_1 = '11111111-1111-4111-8111-111111111111';
const ORG_2 = '22222222-2222-4222-8222-222222222222';
const ORG_3 = '33333333-3333-4333-8333-333333333333';

describe.skipIf(!runPg)('Review pool concurrency and eviction on PostgreSQL', () => {
  it('reuses active pools without duplication, applies 503 backpressure at capacity, and evicts idle pools', async () => {
    const config = loadApiConfig();
    let openedCount = 0;
    const provider = createReviewDatabaseProvider(config.databaseUrl, {
      maxPools: 2,
      idleEvictMs: 1_000,
      open: () => {
        openedCount += 1;
        const pool = createPgPool(config.databaseUrl, { max: 2 });

        return { db: drizzle(pool, { schema }), pool };
      },
    });

    try {
      const lease1a = provider.acquire?.(ORG_1);
      const lease1b = provider.acquire?.(ORG_1);
      const lease2 = provider.acquire?.(ORG_2);

      if (!lease1a || !lease1b || !lease2) {
        throw new Error('Expected active leases');
      }

      expect(lease1a.db).toBe(lease1b.db);
      expect(openedCount).toBe(2);
      expect((await lease1a.db.execute(sql`SELECT 1 AS n`)).rows[0]).toEqual({ n: 1 });
      expect((await lease2.db.execute(sql`SELECT 20 AS n`)).rows[0]).toEqual({ n: 20 });
      expect(lease2.db.$client.totalCount).toBeGreaterThanOrEqual(1);

      /* Capacity full with active leases rejects new orgs */
      expect(() => provider.acquire?.(ORG_3)).toThrow(/busy/i);
      expect(openedCount).toBe(2);

      /* Active ORG_1 stays healthy after backpressure */
      expect((await lease1b.db.execute(sql`SELECT 2 AS n`)).rows[0]).toEqual({ n: 2 });

      /* Releasing ORG_2 frees one slot for ORG_3 */
      lease2.release();
      const lease3 = provider.acquire?.(ORG_3);

      expect(lease3).toBeDefined();
      expect(openedCount).toBe(3);
      expect((await lease1a.db.execute(sql`SELECT 3 AS n`)).rows[0]).toEqual({ n: 3 });
      await expect(lease2.db.$client.query('SELECT 4 AS n')).rejects.toThrow(/Cannot use a pool after calling end/);
      await vi.waitFor(() => {
        expect(lease2.db.$client.totalCount).toBe(0);
      });

      if (lease3) {
        expect((await lease3.db.execute(sql`SELECT 5 AS n`)).rows[0]).toEqual({ n: 5 });
        lease3.release();
      }

      lease1a.release();
      lease1b.release();
    } finally {
      await provider.close?.();
    }
  });
});
