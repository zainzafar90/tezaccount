import { hashKey, type DehydratedState, type QueryKey, type QueryState } from '@tanstack/react-query';
import { z } from 'zod';

type DehydratedQuery = DehydratedState['queries'][number];

export interface QueryCacheRow {
  hash: string;
  buster: string;
  body: string;
  savedAt: number;
}

export interface SavedQuery {
  queryKey: QueryKey;
  data: unknown;
  dataUpdatedAt: number;
  queryType?: 'infinite';
}

export const QUERY_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60_000;
export const QUERY_CACHE_MAX_ROWS = 200;

const BIGINT_TAG = '$bigint';
const UNSAVED_AREAS = new Set(['session', 'catalog']);
const UNSAVED_REGISTERS = new Set(['invoice-preview']);
const bigintTag = z.strictObject({ [BIGINT_TAG]: z.string().regex(/^-?\d+$/) });
const savedQuery = z.strictObject({
  queryKey: z.array(z.unknown()).min(1),
  data: z.unknown().refine((value) => value !== undefined),
  dataUpdatedAt: z.number().int().positive(),
  queryType: z.literal('infinite').optional(),
});
const signedOut = z.object({ status: z.literal('signed_out') });

function tagBigint(_key: string, value: unknown): unknown {
  return typeof value === 'bigint' ? { [BIGINT_TAG]: value.toString() } : value;
}

function reviveBigint(_key: string, value: unknown): unknown {
  if (typeof value !== 'object' || value === null || !(BIGINT_TAG in value)) {
    return value;
  }

  const tag = bigintTag.safeParse(value);

  return tag.success ? BigInt(tag.data[BIGINT_TAG]) : value;
}

export function shouldSaveQuery(queryKey: QueryKey): boolean {
  const [area, , register] = queryKey;

  return !UNSAVED_AREAS.has(String(area)) && !UNSAVED_REGISTERS.has(String(register));
}

export function isSignedOutSession(queryKey: QueryKey, data: unknown): boolean {
  return queryKey[0] === 'session' && signedOut.safeParse(data).success;
}

export function encodeSavedQuery(query: SavedQuery): string {
  return JSON.stringify(query, tagBigint);
}

export function decodeSavedQuery(body: string): SavedQuery | null {
  let value: unknown;

  try {
    value = JSON.parse(body, reviveBigint);
  } catch {
    return null;
  }

  const parsed = savedQuery.safeParse(value);

  return parsed.success ? parsed.data : null;
}

function successState(data: unknown, dataUpdatedAt: number): QueryState {
  return {
    data,
    dataUpdatedAt,
    dataUpdateCount: 1,
    error: null,
    errorUpdateCount: 0,
    errorUpdatedAt: 0,
    fetchFailureCount: 0,
    fetchFailureReason: null,
    fetchMeta: null,
    isInvalidated: false,
    status: 'success',
    fetchStatus: 'idle',
  };
}

function toDehydrated({ queryKey, data, dataUpdatedAt, queryType }: SavedQuery): DehydratedQuery {
  return {
    queryKey,
    queryHash: hashKey(queryKey),
    state: successState(data, dataUpdatedAt),
    dehydratedAt: dataUpdatedAt,
    ...(queryType ? { queryType } : {}),
  };
}

export function pickRestorable(rows: readonly QueryCacheRow[], buster: string, now: number) {
  const newest = [...rows].sort((a, b) => b.savedAt - a.savedAt);
  const queries: DehydratedQuery[] = [];
  const stale: string[] = [];

  for (const row of newest) {
    const fresh = row.buster === buster && now - row.savedAt <= QUERY_CACHE_MAX_AGE_MS;
    const saved = fresh && queries.length < QUERY_CACHE_MAX_ROWS ? decodeSavedQuery(row.body) : null;

    if (saved && hashKey(saved.queryKey) === row.hash) {
      queries.push(toDehydrated(saved));
    } else {
      stale.push(row.hash);
    }
  }

  return { queries, stale };
}
