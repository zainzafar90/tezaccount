import { reportClientException } from '../../app/client-error-reporter';
import { ApiHttpError, requestJson } from '../../app/http-client';
import type { SearchPartyHit, SearchProductHit } from './masters-search.api';
import type { SyncDbOp } from './masters-sync-db';

export type SyncEntityType = 'customers' | 'suppliers' | 'products';
export type SyncRecord = SearchPartyHit | SearchProductHit;

export interface SyncPageRes<T> {
  serverTime: string;
  full: boolean;
  hasMore: boolean;
  nextCursorId: string | null;
  items: T[];
}

export interface SyncEntryMeta {
  type: SyncEntityType;
  branchId?: string | null;
  authBlocked?: boolean;
}

export interface SyncStoreState<T> {
  items: T[];
  cursor: string | null;
  ready: boolean;
  syncing: boolean;
  capped: boolean;
  lastSyncedAt: number;
  lastError: string | null;
  lastErrorAt: number;
}

export const PASSIVE_TTL_MS = 15_000;
export const ERROR_BACKOFF_MS = 15_000;
export const AUTH_BACKOFF_MS = 5 * 60_000;
export const CAPPED_COOLDOWN_MS = 10 * 60_000;
export const SYNC_PAGE_LIMIT = 500;
export const SYNC_MAX_PAGES = 20;

export function isSyncAuthError(error: unknown): boolean {
  return error instanceof ApiHttpError && (error.status === 401 || error.status === 403);
}

export function reportSyncError(stage: 'network' | SyncDbOp, error: unknown): void {
  if (stage === 'network') {
    if (isSyncAuthError(error)) {
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return;
    }
  }

  reportClientException({ source: 'masters_sync', error, componentStack: `masters-sync:${stage}` });
}

export function shouldSkipSync(
  current: SyncStoreState<SyncRecord> | undefined,
  meta: SyncEntryMeta,
  force: boolean,
  now: number
): boolean {
  if (!current) {
    return false;
  }

  /* Capped orgs use server search until cooldown expires */
  if (current.capped && now - current.lastSyncedAt < CAPPED_COOLDOWN_MS) {
    return true;
  }

  if (force) {
    return false;
  }

  if (current.ready && now - current.lastSyncedAt < PASSIVE_TTL_MS) {
    return true;
  }

  const backoffMs = meta.authBlocked ? AUTH_BACKOFF_MS : ERROR_BACKOFF_MS;

  return current.lastErrorAt > 0 && now - current.lastErrorAt < backoffMs;
}

export async function pullDeltaPages(
  type: SyncEntityType,
  since: string | null,
  isCurrentEpoch: () => boolean,
  branchId?: string | null
) {
  const collected: SyncRecord[] = [];
  let cursorId: string | null = null;
  let serverTime = since ?? new Date().toISOString();
  let full = !since;
  let capped = false;

  for (let page = 0; page < SYNC_MAX_PAGES; page += 1) {
    const qs = new URLSearchParams({ type, limit: String(SYNC_PAGE_LIMIT) });

    if (since) {
      qs.set('updatedAfter', since);
    }

    if (cursorId) {
      qs.set('cursorId', cursorId);
    }

    const reqInit = branchId === undefined ? undefined : { branchId };
    const res = await requestJson<SyncPageRes<SyncRecord>>(`/api/masters/sync?${qs.toString()}`, reqInit);

    if (!isCurrentEpoch()) {
      return null;
    }

    if (!res || !Array.isArray(res.items) || typeof res.serverTime !== 'string') {
      throw new Error('Invalid masters sync response payload');
    }

    if (page === 0) {
      serverTime = res.serverTime;
      full = res.full;
    }

    collected.push(...res.items);

    if (!res.hasMore || !res.nextCursorId) {
      break;
    }

    cursorId = res.nextCursorId;
    capped = page === SYNC_MAX_PAGES - 1;
  }

  return { collected, serverTime, full, capped };
}
