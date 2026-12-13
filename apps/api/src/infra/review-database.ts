import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { z } from 'zod';
import * as schema from '@tezaccount/db';
import { createPgPool, organizations, withTenantTx, type TezAccountDb } from '@tezaccount/db';
import { DomainError, ForbiddenError, NotFoundError } from './errors.js';
import { logWarn } from './logger.js';
import type { AuthenticatedContext } from './tenant-context.js';

export type ReviewDatabaseProvider = ((organizationId: string, mode?: 'demo') => TezAccountDb) & {
  close?: () => Promise<void>;
};

const verifiedClients = new WeakSet<TezAccountDb>();

export function isReviewDatabase(db: TezAccountDb) {
  return verifiedClients.has(db);
}

function databaseName(organizationId: string, mode?: 'demo') {
  const prefix = mode === 'demo' ? 'demo_' : 'review_';

  return prefix + z.string().uuid().parse(organizationId).replaceAll('-', '').toLowerCase();
}

export function reviewDatabaseUrl(databaseUrl: string, organizationId: string, mode?: 'demo') {
  const url = new URL(databaseUrl);
  const options = url.searchParams.get('options')?.trim();

  url.pathname = '/' + databaseName(organizationId, mode);

  if (mode !== 'demo') {
    url.searchParams.set('options', [options, '-c default_transaction_read_only=on'].filter(Boolean).join(' '));
  }

  return url.toString();
}

function openReviewDatabase(databaseUrl: string, organizationId: string, mode?: 'demo') {
  const pool = createPgPool(reviewDatabaseUrl(databaseUrl, organizationId, mode));

  pool.on('error', () => logWarn('review.connection_lost', 'Idle review database connection lost'));

  return { db: drizzle(pool, { schema }), pool };
}

export function createReviewDatabaseProvider(databaseUrl: string) {
  const clients = new Map<string, ReturnType<typeof openReviewDatabase>>();
  const provider = (organizationId: string, mode?: 'demo') => {
    const key = databaseName(organizationId, mode);
    const entry = clients.get(key) ?? openReviewDatabase(databaseUrl, organizationId, mode);

    clients.set(key, entry);

    return entry.db;
  };

  provider.close = async () => {
    const entries = [...clients.values()];

    clients.clear();
    await Promise.allSettled(entries.map((entry) => entry.pool.end()));
  };

  return provider;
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

export async function getVerifiedReviewDb(
  getReviewDb: ReviewDatabaseProvider | undefined, organizationId: string, actorId: string, reviewAsOf: string, mode?: 'demo'
): Promise<TezAccountDb> {
  const unavailable = new DomainError('Organization review is unavailable', 503, 'REVIEW_UNAVAILABLE');

  if (!getReviewDb) {
    throw unavailable;
  }

  try {
    const demo = mode === 'demo';
    const db = demo ? getReviewDb(organizationId, mode) : getReviewDb(organizationId);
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
        AND current_database() = ${databaseName(organizationId, mode)}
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

    return db;
  } catch {
    throw unavailable;
  }
}
