import type { QueryKey } from '@tanstack/react-query';
import { workspaceScope, type SessionResponse } from '../features/auth/auth.api';
import { workspaceKeyOf } from './workspace-query-key';

export const QUERY_CACHE_VERSION = 3;
export const QUERY_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const QUERY_CACHE_MAX_ENTRIES = 24;
export const QUERY_CACHE_MAX_BYTES = 512 * 1024;

export type QueryCacheScope =
  | { persistable: false }
  | { persistable: true; partition: string; orgScope: string };

export interface PersistedQueryEntry {
  version: number;
  partition: string;
  keyHash: string;
  queryKey: readonly unknown[];
  data: unknown;
  savedAt: number;
}

/* Pure read-only catalogs without form defaults */
const READONLY_CATALOG_HEADS = new Set(['reports-catalog', 'banking-accounts']);

function stablePermissionsDigest(permissions: Record<string, string[]> | undefined): string {
  if (!permissions) {
    return '';
  }

  return Object.keys(permissions)
    .sort()
    .map((resource) => `${resource}:${[...(permissions[resource] ?? [])].sort().join(',')}`)
    .join(';');
}

export function sessionPermissionFingerprint(session: SessionResponse | null | undefined): string {
  if (!session?.authenticated || !session.hasOrganization) {
    return '';
  }

  return [
    session.actorRole ?? '',
    session.isOrgAdmin ? '1' : '0',
    session.canViewCost ? '1' : '0',
    session.canOverrideWarranty ? '1' : '0',
    session.canOverridePrice ? '1' : '0',
    stablePermissionsDigest(session.permissions),
  ].join('|');
}

export function resolveQueryCacheScope(session: SessionResponse | null | undefined): QueryCacheScope {
  if (!session?.authenticated || !session.hasOrganization || !session.organization || !session.user?.id) {
    return { persistable: false };
  }

  if (session.organization.reviewAsOf || session.organization.isolatedDemo) {
    return { persistable: false };
  }

  const orgScope = workspaceScope(session);

  if (!orgScope) {
    return { persistable: false };
  }

  return {
    persistable: true,
    orgScope,
    partition: `v${QUERY_CACHE_VERSION}:${session.user.id}:${orgScope}:${sessionPermissionFingerprint(session)}`,
  };
}

export function isPersistableQueryKey(queryKey: QueryKey, expectedOrgScope: string): boolean {
  if (!expectedOrgScope || !Array.isArray(queryKey) || queryKey.length < 2) {
    return false;
  }

  const ws = workspaceKeyOf(queryKey);
  const head = queryKey[0];

  if (!ws || !ws.startsWith(`${expectedOrgScope}|`) || typeof head !== 'string') {
    return false;
  }

  if (READONLY_CATALOG_HEADS.has(head)) {
    return queryKey.length === 2;
  }

  if (head === 'dashboard') {
    return queryKey.length >= 3;
  }

  return false;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }

  const obj = value as Record<string, unknown>;
  const pairs = Object.keys(obj).sort().filter((k) => obj[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`);

  return `{${pairs.join(',')}}`;
}

export function stableQueryKeyHash(queryKey: QueryKey): string {
  return stableStringify(queryKey);
}

export function isCacheEntryFresh(entry: PersistedQueryEntry, expectedPartition: string, now: number): boolean {
  return (
    entry.version === QUERY_CACHE_VERSION &&
    entry.partition === expectedPartition &&
    Array.isArray(entry.queryKey) &&
    typeof entry.savedAt === 'number' &&
    now - entry.savedAt >= 0 &&
    now - entry.savedAt <= QUERY_CACHE_TTL_MS
  );
}

export function isPayloadWithinBudget(data: unknown): boolean {
  if (data === undefined) {
    return false;
  }

  try {
    const serialized = JSON.stringify(data);

    if (typeof serialized !== 'string') {
      return false;
    }

    return new TextEncoder().encode(serialized).byteLength <= QUERY_CACHE_MAX_BYTES;
  } catch {
    return false;
  }
}
