import { and, asc, eq, gte, gt, sql, type SQL } from 'drizzle-orm';
import {
  customers, suppliers, withTenantTx, type TezAccountDb, type TezAccountTx,
} from '@tezaccount/db';
import { minorToNumber } from '@tezaccount/shared';
import { assertMastersSearchAccess, type MastersActorContext } from './masters-access.helper.js';
import { syncProductsDeltaTx } from './masters-sync-products.helper.js';

export interface MastersSyncInput {
  type: 'products' | 'customers' | 'suppliers';
  updatedAfter?: string;
  cursorId?: string;
  limit?: number;
}

const OVERLAP_MS = 5_000;
const MAX_SYNC_LIMIT = 1_000;

function parseCutoff(updatedAfter?: string): Date | undefined {
  if (!updatedAfter) {
    return undefined;
  }

  const parsed = Date.parse(updatedAfter);

  return Number.isNaN(parsed) ? undefined : new Date(Math.max(0, parsed - OVERLAP_MS));
}

function partyClauses(
  table: typeof customers | typeof suppliers,
  organizationId: string,
  cutoff: Date | undefined,
  cursorId: string | undefined
): SQL[] {
  const clauses: SQL[] = [
    eq(table.organizationId, organizationId),
    cutoff ? gte(table.updatedAt, cutoff) : eq(table.status, 'active'),
  ];

  if (cursorId) {
    clauses.push(gt(table.id, cursorId));
  }

  return clauses;
}

function pageResult<T extends { id: string }>(
  type: MastersSyncInput['type'], serverTime: string, full: boolean, rows: T[], limit: number
) {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];

  return { type, serverTime, full, hasMore, nextCursorId: hasMore && last ? last.id : null, items };
}

/* Pin watermark to oldest open transaction start */
async function readSafeSyncWatermarkTx(tx: TezAccountTx): Promise<string> {
  const [clockRow] = await tx
    .select({
      now: sql<string>`LEAST(
        transaction_timestamp(),
        COALESCE(
          GREATEST(
            (
              SELECT MIN(xact_start)
              FROM pg_stat_activity
              WHERE datname = current_database()
                AND pid <> pg_backend_pid()
                AND xact_start IS NOT NULL
                AND state IS DISTINCT FROM 'idle'
            ),
            transaction_timestamp() - interval '10 minutes'
          ),
          transaction_timestamp()
        )
      )::timestamptz::text`,
    })
    .from(sql`(SELECT 1) AS _t`);

  return new Date(clockRow?.now ?? Date.now()).toISOString();
}

export async function syncMastersDelta(
  db: TezAccountDb, organizationId: string, input: MastersSyncInput, actor?: MastersActorContext
) {
  assertMastersSearchAccess(actor, input.type);

  const limit = Math.min(Math.max(input.limit ?? 500, 1), MAX_SYNC_LIMIT);
  const cutoff = parseCutoff(input.updatedAfter);
  const full = !cutoff;

  return withTenantTx(
    db,
    organizationId,
    async (tx) => {
      const serverTime = await readSafeSyncWatermarkTx(tx);

      if (input.type === 'customers') {
        const rows = await tx.select().from(customers)
          .where(and(...partyClauses(customers, organizationId, cutoff, input.cursorId)))
          .orderBy(asc(customers.id)).limit(limit + 1);

        return pageResult('customers', serverTime, full, rows.map((c) => ({
          id: c.id, accountNumber: c.accountNumber, businessName: c.businessName, phone: c.phone ?? '',
          termDays: c.termDays, creditLimit: minorToNumber(c.creditLimitMinor),
          creditLimitMinor: c.creditLimitMinor.toString(), defaultDiscountPct: c.defaultDiscountBps / 100, status: c.status,
        })), limit);
      }

      if (input.type === 'suppliers') {
        const rows = await tx.select().from(suppliers)
          .where(and(...partyClauses(suppliers, organizationId, cutoff, input.cursorId)))
          .orderBy(asc(suppliers.id)).limit(limit + 1);

        return pageResult('suppliers', serverTime, full, rows.map((s) => ({
          id: s.id, accountNumber: s.accountNumber, businessName: s.businessName,
          phone: s.phone ?? '', termDays: s.termDays, status: s.status,
        })), limit);
      }

      return syncProductsDeltaTx(tx, {
        organizationId,
        cutoff,
        cursorId: input.cursorId,
        limit,
        serverTime,
        actor,
      });
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' }
  );
}
