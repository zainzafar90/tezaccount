import { describe, expect, it } from 'vitest';
import type { SessionResponse } from '../features/auth/auth.api';
import {
  isCacheEntryFresh,
  isPayloadWithinBudget,
  isPersistableQueryKey,
  QUERY_CACHE_TTL_MS,
  QUERY_CACHE_VERSION,
  resolveQueryCacheScope,
  sessionPermissionFingerprint,
  stableQueryKeyHash,
} from './query-cache-policy';
import { buildWorkspaceKey, scopedQueryKey } from './workspace-query-key';

function makeSession(overrides: Partial<SessionResponse> = {}): SessionResponse {
  return {
    authenticated: true,
    hasOrganization: true,
    devMode: false,
    user: { id: 'user-1', name: 'Owner', email: 'owner@test.pk' },
    organization: {
      id: 'org-1',
      name: 'Shop A',
      slug: 'shop-a',
      baseCurrency: 'PKR',
      fiscalMode: 'off',
      businessUnitLabel: 'Branch',
    },
    actorRole: 'owner',
    isOrgAdmin: true,
    canViewCost: true,
    canOverrideWarranty: true,
    permissions: { customers: ['view', 'create'], banking: ['view'] },
    ...overrides,
  };
}

describe('query-cache-policy', () => {
  it('partitions cache by user, org, role, admin, cost visibility, and effective permissions', () => {
    const a = resolveQueryCacheScope(makeSession());
    const b = resolveQueryCacheScope(makeSession({ canViewCost: false }));
    const c = resolveQueryCacheScope(makeSession({ actorRole: 'cashier' }));
    const d = resolveQueryCacheScope(makeSession({ isOrgAdmin: false }));
    const e = resolveQueryCacheScope(makeSession({ permissions: { banking: ['view'] } }));
    const f = resolveQueryCacheScope(makeSession({ user: { id: 'user-2', name: 'Staff', email: 's@test.pk' } }));

    expect([a, b, c, d, e, f].every((s) => s.persistable)).toBe(true);

    const partitions = [a, b, c, d, e, f].map((s) => (s.persistable ? s.partition : ''));

    expect(new Set(partitions).size).toBe(6);
    expect(sessionPermissionFingerprint(makeSession({ permissions: { banking: ['view'], customers: ['create', 'view'] } }))).toBe(
      sessionPermissionFingerprint(makeSession())
    );
  });

  it('refuses persistence for unauthenticated, review mode, and isolated demo', () => {
    const baseOrg = {
      id: 'org-1',
      name: 'Shop A',
      slug: 'shop-a',
      baseCurrency: 'PKR',
      fiscalMode: 'off' as const,
      businessUnitLabel: 'Branch',
    };

    expect(resolveQueryCacheScope(null)).toEqual({ persistable: false });
    expect(resolveQueryCacheScope(makeSession({ authenticated: false }))).toEqual({ persistable: false });
    expect(resolveQueryCacheScope(makeSession({ organization: { ...baseOrg, reviewAsOf: '2026-12-10' } }))).toEqual({
      persistable: false,
    });
    expect(resolveQueryCacheScope(makeSession({ organization: { ...baseOrg, isolatedDemo: true } }))).toEqual({
      persistable: false,
    });
  });

  it('allows only pure read-only catalogs and dashboard views matching expected org', () => {
    const orgWs = buildWorkspaceKey('org-1', null, false);
    const brWs = buildWorkspaceKey('org-1', 'br-1', true);
    const otherWs = buildWorkspaceKey('org-2', 'br-1', true);

    expect(isPersistableQueryKey(scopedQueryKey(['reports-catalog'], orgWs), 'org-1')).toBe(true);
    expect(isPersistableQueryKey(scopedQueryKey(['banking-accounts'], orgWs), 'org-1')).toBe(true);
    expect(isPersistableQueryKey(scopedQueryKey(['dashboard', 'executive', 'fy', 6, ''], brWs), 'org-1')).toBe(true);

    /* Never persist editable forms, posting dates, branch authority, or party balances */
    expect(isPersistableQueryKey(scopedQueryKey(['org-profile'], orgWs), 'org-1')).toBe(false);
    expect(isPersistableQueryKey(scopedQueryKey(['shell-summary'], orgWs), 'org-1')).toBe(false);
    expect(isPersistableQueryKey(scopedQueryKey(['khata', 50, 0, '', 1, '', 0], orgWs), 'org-1')).toBe(false);
    expect(isPersistableQueryKey(scopedQueryKey(['warehouses-overview'], brWs), 'org-1')).toBe(false);
    expect(isPersistableQueryKey(scopedQueryKey(['accounting', 'accounts'], orgWs), 'org-1')).toBe(false);
    expect(isPersistableQueryKey(scopedQueryKey(['sales-customers', { limit: 25 }], brWs), 'org-1')).toBe(false);
    expect(isPersistableQueryKey(scopedQueryKey(['sales-register', { limit: 25, slim: true }], brWs), 'org-1')).toBe(false);
    expect(isPersistableQueryKey(scopedQueryKey(['purchases', 'suppliers', { limit: 25 }], brWs), 'org-1')).toBe(false);
    expect(isPersistableQueryKey(scopedQueryKey(['reports-catalog'], otherWs), 'org-1')).toBe(false);
    expect(isPersistableQueryKey(scopedQueryKey(['session'], orgWs), 'org-1')).toBe(false);
  });

  it('produces stable key hashes independent of object key insertion order', () => {
    const a = stableQueryKeyHash(['dashboard', { limit: 25, period: 'fy' }, { __ws: 'org-1|br:a' }]);
    const b = stableQueryKeyHash(['dashboard', { period: 'fy', limit: 25 }, { __ws: 'org-1|br:a' }]);

    expect(a).toBe(b);
  });

  it('enforces TTL, partition equality, and UTF-8 byte budget', () => {
    const now = 1_700_000_000_000;
    const base = {
      version: QUERY_CACHE_VERSION,
      partition: 'v3:u1:org-1:owner|1|1|1|0|',
      keyHash: 'k',
      queryKey: ['reports-catalog', { __ws: 'org-1|org' }],
      data: { engines: [] },
      savedAt: now - 1000,
    };

    expect(isCacheEntryFresh(base, base.partition, now)).toBe(true);
    expect(isCacheEntryFresh(base, 'v3:u2:org-1:owner|1|1|1|0|', now)).toBe(false);
    expect(isCacheEntryFresh({ ...base, savedAt: now - QUERY_CACHE_TTL_MS - 1 }, base.partition, now)).toBe(false);
    expect(isPayloadWithinBudget({ ok: true })).toBe(true);
    expect(isPayloadWithinBudget('پ'.repeat(300 * 1024))).toBe(false);
  });
});
