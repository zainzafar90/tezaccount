import { and, eq, getTableColumns, gt, notInArray, type SQL } from 'drizzle-orm';
import { purchaseOrders, supplierBills, suppliers, type TezAccountTx } from '@tezaccount/db';

const MAX_RECENT_ROWS = 500;
const MAX_OPEN_ROWS = 5000;
const CLOSED_PO_STATUSES = ['fulfilled', 'voided', 'cancelled', 'rejected', 'review_rejected'] as const;

function mergeUniqueRows<T extends { id: string }>(recent: T[], open: T[]): T[] {
  const seen = new Set(recent.map((row) => row.id));
  const merged = [...recent];

  for (const row of open) {
    if (!seen.has(row.id)) {
      seen.add(row.id);
      merged.push(row);
    }
  }

  return merged;
}

/* Keep open POs reachable; bound closed history. */
export async function loadUnpaginatedPoRowsTx(
  tx: TezAccountTx,
  organizationId: string,
  poWhere: SQL | undefined,
  poOrder: SQL[]
) {
  const joinSup = and(eq(suppliers.organizationId, organizationId), eq(suppliers.id, purchaseOrders.supplierId));
  const openWhere = and(poWhere, notInArray(purchaseOrders.status, [...CLOSED_PO_STATUSES]));
  const [recent, open] = await Promise.all([
    tx.select(getTableColumns(purchaseOrders)).from(purchaseOrders).leftJoin(suppliers, joinSup).where(poWhere).orderBy(...poOrder).limit(MAX_RECENT_ROWS),
    tx.select(getTableColumns(purchaseOrders)).from(purchaseOrders).leftJoin(suppliers, joinSup).where(openWhere).orderBy(...poOrder).limit(MAX_OPEN_ROWS),
  ]);

  return mergeUniqueRows(recent, open);
}

/* Keep open bills reachable for payment defaults. */
export async function loadUnpaginatedBillRowsTx(
  tx: TezAccountTx,
  organizationId: string,
  billWhere: SQL | undefined,
  billOrder: SQL[]
) {
  const joinSup = and(eq(suppliers.organizationId, organizationId), eq(suppliers.id, supplierBills.supplierId));
  const openWhere = and(
    billWhere,
    eq(supplierBills.docType, 'VI'),
    notInArray(supplierBills.status, ['voided', 'draft']),
    gt(supplierBills.balanceDueMinor, 0n)
  );
  const [recent, open] = await Promise.all([
    tx.select(getTableColumns(supplierBills)).from(supplierBills).leftJoin(suppliers, joinSup).where(billWhere).orderBy(...billOrder).limit(MAX_RECENT_ROWS),
    tx.select(getTableColumns(supplierBills)).from(supplierBills).leftJoin(suppliers, joinSup).where(openWhere).orderBy(...billOrder).limit(MAX_OPEN_ROWS),
  ]);

  return mergeUniqueRows(recent, open);
}
