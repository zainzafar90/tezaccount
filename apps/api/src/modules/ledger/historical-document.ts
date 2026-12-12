import { sql, type SQLWrapper } from 'drizzle-orm';
import { salesInvoices, supplierBills, type TezAccountTx } from '@tezaccount/db';
import { StateConflictError } from '../../infra/errors.js';

export function historicalDocument(org: string, journalId: SQLWrapper) {
  return sql<boolean>`EXISTS (
    SELECT FROM journal_entries historical
    WHERE historical.organization_id = ${org} AND historical.id = ${journalId}
      AND historical.source_entity_type = 'octal_history'
  )`;
}

export async function requireNativeDocumentTx(
  tx: TezAccountTx, org: string, kind: 'sale' | 'purchase', id: string
) {
  const table = kind === 'sale' ? salesInvoices : supplierBills;
  const { rows } = await tx.execute(sql`
    SELECT 1 FROM ${table}
    WHERE ${table.organizationId} = ${org} AND ${table.id} = ${id}
      AND ${historicalDocument(org, table.journalEntryId)}
  `);

  if (rows.length) {
    throw new StateConflictError(
      'Imported documents cannot be returned, claimed or voided without original stock and credit links.',
      'HISTORICAL_DOCUMENT_RESTRICTED'
    );
  }
}
