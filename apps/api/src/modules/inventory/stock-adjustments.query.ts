import { sql } from 'drizzle-orm';
import { withTenantTx, type TezAccountDb } from '@tezaccount/db';
import { minorToNumber } from '@tezaccount/shared';
import { escapeLikeToken } from '../../infra/pagination.helper.js';
import type { ActorRole } from '../../infra/tenant-context.js';
import { isCostHiddenForActorTx } from '../pdf/pdf-access.helper.js';
import { stockHistoryCutoffTx } from './imported-stock.js';

export interface StockAdjustmentListOptions {
  limit?: number;
  offset?: number;
  q?: string;
  direction?: 'in' | 'out';
}

type Actor = { actorId?: string; actorRole: ActorRole; hideCostAndMargin?: boolean; permissions?: Record<string, string[]> };

type AdjustmentRow = {
  id: string | null;
  voucher: string;
  kind: string;
  date: string;
  products: string | null;
  item_count: number;
  reference: string;
  value: string;
  total: string;
  count: number;
};

function historicalAdjustments(org: string, cutoff: string) {
  return sql`
    SELECT coalesce(m.journal_id, m.source_document) AS id, m.doc_type AS kind,
      min(m.effective_date)::text AS date, coalesce(j.voucher_no, min(m.reference)) AS voucher,
      coalesce(j.reference, j.memo, '') AS reference, j.created_at,
      count(DISTINCT m.product_id)::int AS item_count,
      string_agg(DISTINCT p.code || ' · ' || p.name, ', ' ORDER BY p.code || ' · ' || p.name) AS products
    FROM imported.movements m
    JOIN products p ON (p.organization_id, p.id) = (m.organization_id, m.product_id)
    LEFT JOIN journal_entries j ON (j.organization_id, j.id) = (m.organization_id, m.journal_id)
    WHERE m.organization_id = ${org} AND m.doc_type IN ('ADI','ADO') AND m.effective_date <= ${cutoff}::date
      AND (j.source_entity_type = 'octal_history' OR (m.journal_id IS NULL AND m.value_minor = 0))
    GROUP BY coalesce(m.journal_id, m.source_document), m.doc_type, j.id
  `;
}

export async function listStockAdjustments(db: TezAccountDb, organizationId: string, actor?: Actor, opts?: StockAdjustmentListOptions) {
  const limit = Math.min(Math.max(opts?.limit ?? 50, 1), 500);
  const offset = Math.max(opts?.offset ?? 0, 0);
  const search = opts?.q?.trim();
  const pattern = `%${escapeLikeToken(search ?? '')}%`;

  return withTenantTx(
    db,
    organizationId,
    async (tx) => {
      const hideCost = actor
        ? await isCostHiddenForActorTx(tx, organizationId, actor.actorId, actor.actorRole, actor.permissions)
        : false;
      const cutoff = await stockHistoryCutoffTx(tx, organizationId);
      const { rows } = await tx.execute<AdjustmentRow>(sql`
        WITH documents AS (
          SELECT j.id, j.voucher_type::text AS kind, j.entry_date AS date, j.voucher_no AS voucher,
            coalesce(j.reference, j.memo, '') AS reference, j.created_at,
            count(DISTINCT l.product_id)::int AS item_count,
            string_agg(DISTINCT p.code || ' · ' || p.name, ', ' ORDER BY p.code || ' · ' || p.name) AS products
          FROM journal_entries j
          LEFT JOIN journal_lines l ON (l.organization_id, l.journal_entry_id) = (j.organization_id, j.id)
          LEFT JOIN products p ON (p.organization_id, p.id) = (l.organization_id, l.product_id)
          WHERE j.organization_id = ${organizationId} AND j.voucher_type IN ('ADI','ADO')
            ${cutoff ? sql`AND j.source_entity_type IS DISTINCT FROM 'octal_history'` : sql.empty()}
          GROUP BY j.id
          ${cutoff ? sql`UNION ALL ${historicalAdjustments(organizationId, cutoff)}` : sql.empty()}
        ), filtered AS (
          SELECT d.*, ${hideCost ? sql`NULL::numeric` : sql`coalesce((
            SELECT sum(l.debit_base_minor) FROM journal_lines l
            WHERE l.organization_id = ${organizationId} AND l.journal_entry_id = d.id
          ), 0)`} AS value
          FROM documents d
          WHERE true
            ${opts?.direction ? sql`AND kind = ${opts.direction === 'in' ? 'ADI' : 'ADO'}` : sql.empty()}
            ${search ? sql`AND (voucher ILIKE ${pattern} OR reference ILIKE ${pattern} OR products ILIKE ${pattern})` : sql.empty()}
        ), totals AS (
          SELECT count(*)::int AS count, coalesce(sum(value), 0)::text AS total FROM filtered
        ), page AS (
          SELECT * FROM filtered ORDER BY date DESC, created_at DESC NULLS LAST, id DESC LIMIT ${limit} OFFSET ${offset}
        )
        SELECT totals.*, page.* FROM totals LEFT JOIN page ON true
        ORDER BY page.date DESC, page.created_at DESC NULLS LAST, page.id DESC
      `);

      return {
        hideCostAndMargin: hideCost,
        totalAdjustments: rows[0]?.count ?? 0,
        filteredTotalValue: hideCost ? null : minorToNumber(BigInt(rows[0]?.total ?? 0)),
        adjustments: rows.flatMap(row => row.id ? [{
          id: row.id, voucherNo: row.voucher, direction: row.kind === 'ADI' ? 'in' : 'out',
          date: row.date, productName: row.products ?? 'Stock Adjustment', itemCount: row.item_count ?? 1,
          reference: row.reference, value: hideCost ? null : minorToNumber(BigInt(row.value)),
        }] : []),
      };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' }
  );
}
