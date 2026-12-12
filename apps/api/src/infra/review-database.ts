import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { z } from 'zod';
import * as schema from '@tezaccount/db';
import { createPgPool, organizations, withTenantTx, type TezAccountDb } from '@tezaccount/db';
import { DomainError, ForbiddenError, NotFoundError } from './errors.js';
import { logWarn } from './logger.js';
import type { AuthenticatedContext } from './tenant-context.js';

export type ReviewDatabaseProvider = (organizationId: string) => TezAccountDb;

const verifiedClients = new WeakSet<TezAccountDb>();

export function isReviewDatabase(db: TezAccountDb) {
  return verifiedClients.has(db);
}

function databaseName(organizationId: string) {
  return 'review_' + z.string().uuid().parse(organizationId).replaceAll('-', '').toLowerCase();
}

export function reviewDatabaseUrl(databaseUrl: string, organizationId: string) {
  const url = new URL(databaseUrl);
  const options = url.searchParams.get('options')?.trim();

  url.pathname = '/' + databaseName(organizationId);
  url.searchParams.set('options', [options, '-c default_transaction_read_only=on'].filter(Boolean).join(' '));

  return url.toString();
}

function openReviewDatabase(databaseUrl: string, organizationId: string) {
  const pool = createPgPool(reviewDatabaseUrl(databaseUrl, organizationId));

  pool.on('error', () => logWarn('review.connection_lost', 'Idle review database connection lost'));

  return drizzle(pool, { schema });
}

export function createReviewDatabaseProvider(databaseUrl: string) {
  const clients = new Map<string, ReturnType<typeof openReviewDatabase>>();

  return (organizationId: string) => {
    const db = clients.get(organizationId) ?? openReviewDatabase(databaseUrl, organizationId);

    clients.set(organizationId, db);

    return db;
  };
}

async function reviewMarker(db: TezAccountDb, id: string) {
  const [org] = await withTenantTx(db, id, tx => tx.select({
    day: organizations.reviewAsOf,
    owner: organizations.reviewOwnerId,
    held: organizations.migrationHold,
    status: organizations.status,
  }).from(organizations).where(eq(organizations.id, id)));

  return org;
}

export async function authorizedReviewDay(
  db: TezAccountDb, actor: AuthenticatedContext, authenticatedOrgId?: string
): Promise<string | undefined> {
  const org = await reviewMarker(db, actor.organizationId);

  if (!org) {
    throw new NotFoundError('Organization not found');
  }

  if (authenticatedOrgId && authenticatedOrgId !== actor.organizationId) {
    const requested = await reviewMarker(db, authenticatedOrgId);

    if (requested?.day || requested?.owner) {
      throw new ForbiddenError('Review membership is unavailable');
    }
  }

  if (org.day === null && org.owner === null) {
    return undefined;
  }

  if (!org.held || !org.day || org.status !== 'active' || org.owner !== actor.actorId
    || !actor.isOrgAdmin || actor.actorRole !== 'owner' || authenticatedOrgId !== actor.organizationId) {
    throw new ForbiddenError('Organization review requires the designated active administrator');
  }

  return org.day;
}

export async function getVerifiedReviewDb(
  getReviewDb: ReviewDatabaseProvider | undefined, organizationId: string, actorId: string, reviewAsOf: string
): Promise<TezAccountDb> {
  const unavailable = new DomainError('Organization review is unavailable', 503, 'REVIEW_UNAVAILABLE');

  if (!getReviewDb) {
    throw unavailable;
  }

  try {
    const db = getReviewDb(organizationId);
    const [target] = await withTenantTx(db, organizationId, tx => tx.select({
      owner: organizations.reviewOwnerId,
      valid: sql<boolean>`
        public.review_database_matches(${organizationId}::uuid, ${reviewAsOf}::date)
        AND current_database() = ${databaseName(organizationId)}
        AND current_setting('transaction_read_only') = 'on'
        AND current_setting('default_transaction_read_only') = 'on'
        AND row_security_active('public.organizations'::regclass)
      `,
    }).from(organizations).where(eq(organizations.id, organizationId)));

    if (!target?.valid || target.owner !== actorId) {
      throw unavailable;
    }

    verifiedClients.add(db);

    return db;
  } catch {
    throw unavailable;
  }
}
