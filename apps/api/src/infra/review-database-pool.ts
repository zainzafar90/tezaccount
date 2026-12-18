import { drizzle } from 'drizzle-orm/node-postgres';
import { z } from 'zod';
import * as schema from '@tezaccount/db';
import { createPgPool, type TezAccountDb } from '@tezaccount/db';
import { DomainError } from './errors.js';
import { logWarn } from './logger.js';

export type ReviewDatabaseClient = ReturnType<typeof openReviewDatabase>['db'];

export interface ReviewDatabaseLease<TDb extends TezAccountDb = TezAccountDb> {
  db: TDb;
  release: () => void;
}

export type ReviewDatabaseProvider<TDb extends TezAccountDb = TezAccountDb> = ((
  organizationId: string, mode?: 'demo'
) => TDb) & {
  acquire?: (organizationId: string, mode?: 'demo') => ReviewDatabaseLease<TDb>;
  close?: () => Promise<void>;
};

export interface ReviewDatabaseProviderOptions {
  maxPools?: number;
  idleEvictMs?: number;
  now?: () => number;
  open?: (url: string, organizationId: string, mode?: 'demo') => { db: ReviewDatabaseClient; pool: { end: () => Promise<void> } };
}

interface ReviewPoolEntry {
  db: ReviewDatabaseClient;
  pool: { end: () => Promise<void> };
  lastUsedAt: number;
  inUse: number;
  ending: boolean;
}

const REVIEW_POOL_MAX = 3;
const DEFAULT_MAX_REVIEW_POOLS = 6;
const DEFAULT_IDLE_EVICT_MS = 10 * 60_000;

export function reviewDatabaseName(organizationId: string, mode?: 'demo'): string {
  const prefix = mode === 'demo' ? 'demo_' : 'review_';

  return prefix + z.string().uuid().parse(organizationId).replaceAll('-', '').toLowerCase();
}

export function reviewDatabaseUrl(databaseUrl: string, organizationId: string, mode?: 'demo'): string {
  const url = new URL(databaseUrl);
  const options = url.searchParams.get('options')?.trim();

  url.pathname = '/' + reviewDatabaseName(organizationId, mode);

  if (mode !== 'demo') {
    url.searchParams.set('options', [options, '-c default_transaction_read_only=on'].filter(Boolean).join(' '));
  }

  return url.toString();
}

function openReviewDatabase(databaseUrl: string, organizationId: string, mode?: 'demo') {
  const pool = createPgPool(reviewDatabaseUrl(databaseUrl, organizationId, mode), {
    max: REVIEW_POOL_MAX,
    onError: (err) => logWarn('review.connection_lost', 'Idle review database connection lost', undefined, err),
  });

  return { db: drizzle(pool, { schema }), pool };
}

export function createReviewDatabaseProvider(
  databaseUrl: string, options: ReviewDatabaseProviderOptions = {}
): ReviewDatabaseProvider<ReviewDatabaseClient> {
  const maxPools = Math.max(1, options.maxPools ?? DEFAULT_MAX_REVIEW_POOLS);
  const idleEvictMs = Math.max(1_000, options.idleEvictMs ?? DEFAULT_IDLE_EVICT_MS);
  const now = options.now ?? (() => Date.now());
  const open = options.open ?? openReviewDatabase;
  const clients = new Map<string, ReviewPoolEntry>();
  const closing = new Set<Promise<void>>();

  let sweepTimer: ReturnType<typeof setInterval> | null = null;

  const endEntry = (entry: ReviewPoolEntry) => {
    if (entry.ending) {
      return;
    }

    entry.ending = true;
    const task = entry.pool.end().catch(() => undefined).finally(() => closing.delete(task));

    closing.add(task);
  };

  const evictIdle = () => {
    const cutoff = now() - idleEvictMs;

    for (const [key, entry] of clients.entries()) {
      if (entry.inUse === 0 && entry.lastUsedAt <= cutoff) {
        clients.delete(key);
        endEntry(entry);
      }
    }

    if (clients.size === 0 && sweepTimer !== null) {
      clearInterval(sweepTimer);
      sweepTimer = null;
    }
  };

  const getOrOpen = (organizationId: string, mode?: 'demo'): ReviewPoolEntry => {
    const key = reviewDatabaseName(organizationId, mode);
    const ts = now();
    const existing = clients.get(key);

    if (existing) {
      existing.lastUsedAt = ts;
      clients.delete(key);
      clients.set(key, existing);

      return existing;
    }

    evictIdle();

    while (clients.size >= maxPools) {
      let oldestIdle: [string, ReviewPoolEntry] | undefined;

      for (const pair of clients.entries()) {
        if (pair[1].inUse === 0 && (!oldestIdle || pair[1].lastUsedAt < oldestIdle[1].lastUsedAt)) {
          oldestIdle = pair;
        }
      }

      if (!oldestIdle) {
        throw new DomainError('Organization review is busy; retry shortly', 503, 'REVIEW_BUSY');
      }

      clients.delete(oldestIdle[0]);
      endEntry(oldestIdle[1]);
    }

    const entry: ReviewPoolEntry = { ...open(databaseUrl, organizationId, mode), lastUsedAt: ts, inUse: 0, ending: false };

    clients.set(key, entry);

    if (sweepTimer === null) {
      sweepTimer = setInterval(evictIdle, Math.min(idleEvictMs, 60_000));
      sweepTimer.unref?.();
    }

    return entry;
  };

  const provider: ReviewDatabaseProvider<ReviewDatabaseClient> = (organizationId, mode) => getOrOpen(organizationId, mode).db;

  provider.acquire = (organizationId, mode) => {
    const key = reviewDatabaseName(organizationId, mode);
    const entry = getOrOpen(organizationId, mode);
    let released = false;

    entry.inUse += 1;

    return {
      db: entry.db,
      release: () => {
        if (released) {
          return;
        }

        released = true;
        entry.inUse = Math.max(0, entry.inUse - 1);
        entry.lastUsedAt = now();

        if (clients.get(key) === entry) {
          clients.delete(key);
          clients.set(key, entry);
        }
      },
    };
  };

  provider.close = async () => {
    if (sweepTimer !== null) {
      clearInterval(sweepTimer);
      sweepTimer = null;
    }

    const entries = [...clients.values()];

    clients.clear();
    entries.forEach(endEntry);
    await Promise.allSettled([...closing]);
  };

  return provider;
}
