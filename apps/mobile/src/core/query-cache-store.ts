import type { QueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { openDatabaseSync } from 'expo-sqlite';
import { z } from 'zod';
import { logFailure } from './api-error';
import type { QueryCacheRow } from './query-cache-codec';
import { restoreQueryCache, saveQueryCache, type QueryCacheStore } from './query-cache-sync';

interface StoredRow {
  hash: string;
  buster: string;
  body: string;
  saved_at: number;
}

const QUERY_CACHE_VERSION = 1;
const SCHEMA = `
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS query_cache (
    hash TEXT PRIMARY KEY NOT NULL,
    buster TEXT NOT NULL,
    body TEXT NOT NULL,
    saved_at INTEGER NOT NULL
  );
`;
const UPSERT = `
  INSERT INTO query_cache (hash, buster, body, saved_at) VALUES (?, ?, ?, ?)
  ON CONFLICT(hash) DO UPDATE SET buster = excluded.buster, body = excluded.body, saved_at = excluded.saved_at
  WHERE excluded.saved_at >= query_cache.saved_at
`;

function openQueryCacheStore(): QueryCacheStore {
  const db = openDatabaseSync('query-cache.db');

  db.execSync(SCHEMA);

  return {
    readAll: () => db.getAllSync<StoredRow>('SELECT hash, buster, body, saved_at FROM query_cache')
      .map((row): QueryCacheRow => ({ hash: row.hash, buster: row.buster, body: row.body, savedAt: row.saved_at })),
    save: async (row) => {
      await db.runAsync(UPSERT, row.hash, row.buster, row.body, row.savedAt);
    },
    remove: (hashes) => db.withTransactionAsync(async () => {
      for (const hash of hashes) {
        await db.runAsync('DELETE FROM query_cache WHERE hash = ?', hash);
      }
    }),
    clear: async () => {
      await db.runAsync('DELETE FROM query_cache');
    },
  };
}

function cacheBuster(): string {
  /* New builds may change cached data shapes */
  const build = z.string().min(1).catch('dev').parse(Constants.expoConfig?.extra?.buildId);

  return `${QUERY_CACHE_VERSION}:${Constants.expoConfig?.version ?? '0'}:${build}`;
}

export function startQueryCache(client: QueryClient): () => void {
  try {
    const store = openQueryCacheStore();
    const buster = cacheBuster();

    restoreQueryCache(client, store, buster);

    return saveQueryCache(client, store, buster);
  } catch (error) {
    logFailure('query-cache-open', error);

    return () => undefined;
  }
}
