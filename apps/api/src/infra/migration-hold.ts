import { eq } from 'drizzle-orm';
import type { MiddlewareHandler } from 'hono';
import { organizations, withTenantTx, type TezAccountDb, type TezAccountTx } from '@tezaccount/db';
import { StateConflictError } from './errors.js';
import type { ApiEnv } from './tenant-context.js';

export class MigrationHoldError extends StateConflictError {
  constructor() {
    super('Organization is on migration hold', 'MIGRATION_HOLD');
  }
}

export async function allowsOrganizationWritesTx(tx: TezAccountTx, organizationId: string) {
  const [org] = await tx.select({ held: organizations.migrationHold }).from(organizations)
    .where(eq(organizations.id, organizationId)).for('share');

  return org?.held === false;
}

export function enforceMigrationHold(db: TezAccountDb): MiddlewareHandler<ApiEnv> {
  return async (c, next) => {
    const organizationId = c.get('organizationId');
    const { method, path } = c.req;
    const report = method === 'POST' && (path === '/api/reports/run' || path === '/api/reports/export');

    if (organizationId && !report && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      const writable = await withTenantTx(db, organizationId, tx => allowsOrganizationWritesTx(tx, organizationId));

      if (!writable) {
        throw new MigrationHoldError();
      }
    }

    await next();
  };
}
