import { eq, sql } from 'drizzle-orm';
import { organizations, withTenantTx, type TezAccountDb } from '@tezaccount/db';
import { DomainError, ForbiddenError, NotFoundError } from './errors.js';
import {
  createReviewDatabaseProvider,
  reviewDatabaseName,
  reviewDatabaseUrl,
  type ReviewDatabaseLease,
  type ReviewDatabaseProvider,
  type ReviewDatabaseProviderOptions,
} from './review-database-pool.js';
import type { AuthenticatedContext } from './tenant-types.js';

export {
  createReviewDatabaseProvider,
  reviewDatabaseUrl,
  type ReviewDatabaseLease,
  type ReviewDatabaseProvider,
  type ReviewDatabaseProviderOptions,
};

const verifiedClients = new WeakSet<TezAccountDb>();

export function isReviewDatabase(db: TezAccountDb) {
  return verifiedClients.has(db);
}

async function reviewMarker(db: TezAccountDb, id: string) {
  const [org] = await withTenantTx(db, id, tx => tx.select({
    isolatedDemo: organizations.isolatedDemo,
    day: organizations.reviewAsOf,
    owner: organizations.reviewOwnerId,
    held: organizations.migrationHold,
    status: organizations.status,
  }).from(organizations).where(eq(organizations.id, id)));

  return org;
}

export async function authorizedReviewDay(
  db: TezAccountDb, actor: AuthenticatedContext, authenticatedOrgId?: string
): Promise<{ day: string; isolatedDemo: boolean } | undefined> {
  const org = await reviewMarker(db, actor.organizationId);

  if (!org) {
    throw new NotFoundError('Organization not found');
  }

  if (authenticatedOrgId && authenticatedOrgId !== actor.organizationId) {
    const requested = await reviewMarker(db, authenticatedOrgId);

    if (requested?.day || requested?.owner || requested?.isolatedDemo) {
      throw new ForbiddenError('Review membership is unavailable');
    }
  }

  if (org.day === null && org.owner === null && org.isolatedDemo === false) {
    return undefined;
  }

  if (!org.held || !org.day || org.status !== 'active' || org.owner !== actor.actorId
    || !actor.isOrgAdmin || actor.actorRole !== 'owner' || authenticatedOrgId !== actor.organizationId) {
    throw new ForbiddenError('Organization review requires the designated active administrator');
  }

  return { day: org.day, isolatedDemo: org.isolatedDemo };
}

export async function acquireVerifiedReviewDb(
  getReviewDb: ReviewDatabaseProvider | undefined, organizationId: string, actorId: string, reviewAsOf: string, mode?: 'demo'
): Promise<ReviewDatabaseLease> {
  const unavailable = new DomainError('Organization review is unavailable', 503, 'REVIEW_UNAVAILABLE');

  if (!getReviewDb) {
    throw unavailable;
  }

  let lease: ReviewDatabaseLease | undefined;

  try {
    const demo = mode === 'demo';

    if (getReviewDb.acquire) {
      lease = demo ? getReviewDb.acquire(organizationId, mode) : getReviewDb.acquire(organizationId);
    } else {
      const db = demo ? getReviewDb(organizationId, mode) : getReviewDb(organizationId);

      lease = { db, release: () => undefined };
    }

    const { db } = lease;
    const readOnly = demo ? 'off' : 'on';
    const matches = demo
      ? sql`public.isolated_demo_matches(${organizationId}::uuid, ${actorId}::uuid, ${reviewAsOf}::date)`
      : sql`public.review_database_matches(${organizationId}::uuid, ${reviewAsOf}::date)`;
    const [target] = await withTenantTx(db, organizationId, tx => tx.select({
      owner: organizations.reviewOwnerId,
      day: organizations.reviewAsOf,
      held: organizations.migrationHold,
      demo: organizations.isolatedDemo,
      fiscal: organizations.fiscalMode,
      valid: sql<boolean>`
        ${matches}
        AND current_database() = ${reviewDatabaseName(organizationId, mode)}
        AND current_setting('transaction_read_only') = ${readOnly}
        AND current_setting('default_transaction_read_only') = ${readOnly}
        AND row_security_active('public.organizations'::regclass)
        AND ${organizations.status} = 'active'
      `,
    }).from(organizations).where(eq(organizations.id, organizationId)));

    if (target?.valid !== true || target.demo !== false) {
      throw unavailable;
    }

    const expectedMarkers = demo
      ? !target.held && target.owner === null && target.day === null && target.fiscal === 'off'
      : target.held && target.owner === actorId && target.day === reviewAsOf;

    if (!expectedMarkers) {
      throw unavailable;
    }

    verifiedClients.add(db);

    return lease;
  } catch (err) {
    lease?.release();

    if (err instanceof DomainError && err.code === 'REVIEW_BUSY') {
      throw err;
    }

    throw unavailable;
  }
}
