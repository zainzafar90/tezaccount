import { hashKey } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import {
  decodeSavedQuery, encodeSavedQuery, isSignedOutSession, pickRestorable,
  QUERY_CACHE_MAX_AGE_MS, QUERY_CACHE_MAX_ROWS, shouldSaveQuery, type QueryCacheRow,
} from './query-cache-codec';
import { queryKeys } from './query-keys';

const NOW = 1_800_000_000_000;
const BUSTER = '1:0.1.0:build-a';

function row(key: readonly unknown[], savedAt: number, overrides: Partial<QueryCacheRow> = {}): QueryCacheRow {
  return {
    hash: hashKey(key),
    buster: BUSTER,
    body: encodeSavedQuery({ queryKey: key, data: { total: 125050n, rows: [] }, dataUpdatedAt: savedAt }),
    savedAt,
    ...overrides,
  };
}

describe('saved query encoding', () => {
  it('round-trips exact bigint money', () => {
    const body = encodeSavedQuery({ queryKey: ['sales', 's'], data: { amount: -900719925474099312345n, label: 'x' }, dataUpdatedAt: NOW });

    expect(decodeSavedQuery(body)).toEqual({ queryKey: ['sales', 's'], data: { amount: -900719925474099312345n, label: 'x' }, dataUpdatedAt: NOW });
  });

  it('keeps look-alike objects that are not bigint tags', () => {
    const data = { $bigint: '12', other: true };
    const body = encodeSavedQuery({ queryKey: ['sales'], data, dataUpdatedAt: NOW });

    expect(decodeSavedQuery(body)?.data).toEqual(data);
  });

  it.each(['not json', '{"queryKey":[],"data":1,"dataUpdatedAt":1}', '{"queryKey":["a"],"dataUpdatedAt":1}', '{"queryKey":["a"],"data":1,"dataUpdatedAt":0}'])(
    'rejects corrupt body %s',
    (body) => {
      expect(decodeSavedQuery(body)).toBeNull();
    },
  );
});

describe('what gets saved', () => {
  it('skips session, catalog and invoice previews', () => {
    expect(shouldSaveQuery(queryKeys.session)).toBe(false);
    expect(shouldSaveQuery(queryKeys.catalog('org'))).toBe(false);
    expect(shouldSaveQuery(queryKeys.salesRegister('s', 'invoice-preview', {}))).toBe(false);
    expect(shouldSaveQuery(queryKeys.salesRegister('s', 'invoices', {}))).toBe(true);
    expect(shouldSaveQuery(queryKeys.register('s', 'suppliers'))).toBe(true);
  });

  it('spots a signed-out session only', () => {
    expect(isSignedOutSession(queryKeys.session, { status: 'signed_out' })).toBe(true);
    expect(isSignedOutSession(queryKeys.session, { status: 'ready' })).toBe(false);
    expect(isSignedOutSession(queryKeys.sales('s'), { status: 'signed_out' })).toBe(false);
  });
});

describe('restoring rows', () => {
  it('restores fresh rows as successful queries', () => {
    const key = queryKeys.salesRegister('s', 'invoices', {});
    const { queries, stale } = pickRestorable([row(key, NOW - 1000)], BUSTER, NOW);

    expect(stale).toEqual([]);
    expect(queries[0]).toMatchObject({ queryKey: key, queryHash: hashKey(key), state: { status: 'success', fetchStatus: 'idle', dataUpdatedAt: NOW - 1000 } });
    expect(queries[0]?.state.data).toEqual({ total: 125050n, rows: [] });
  });

  it('drops other builds, expired, corrupt and mismatched rows', () => {
    const rows = [
      row(['a'], NOW, { buster: 'old' }),
      row(['b'], NOW - QUERY_CACHE_MAX_AGE_MS - 1),
      row(['c'], NOW, { body: '{' }),
      row(['d'], NOW, { hash: hashKey(['other']) }),
    ];
    const { queries, stale } = pickRestorable(rows, BUSTER, NOW);

    expect(queries).toEqual([]);
    expect(stale.sort()).toEqual([hashKey(['a']), hashKey(['b']), hashKey(['c']), hashKey(['other'])].sort());
  });

  it('keeps only the newest rows', () => {
    const rows = Array.from({ length: QUERY_CACHE_MAX_ROWS + 2 }, (_, index) => row(['r', index], NOW - index));
    const { queries, stale } = pickRestorable(rows, BUSTER, NOW);

    expect(queries).toHaveLength(QUERY_CACHE_MAX_ROWS);
    expect(queries[0]?.queryKey).toEqual(['r', 0]);
    expect(stale).toEqual([hashKey(['r', QUERY_CACHE_MAX_ROWS]), hashKey(['r', QUERY_CACHE_MAX_ROWS + 1])]);
  });
});
