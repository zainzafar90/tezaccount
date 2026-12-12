import { sql, type SQL } from 'drizzle-orm';
import type { TezAccountTx } from '@tezaccount/db';
import { minorToNumber, toMinor } from '@tezaccount/shared';
import { StateConflictError } from '../../infra/errors.js';

type HistoricalItem = { code: string; product: string; amount: bigint } & (
  | { productId: string; qty: bigint; unitCost: bigint }
  | { productId: null; qty: null; accountName: string }
);

type Header = { id: string; doc_type: string; total: string; available: boolean };
type Evidence = {
  bill_id: string;
  ordinal: number | null;
  valid: boolean | null;
  selected: boolean;
  code: string;
  title: string;
  amount: string;
  product_id: string | null;
  qty: string;
  rate: string;
  account_name: string;
};

function incomplete(): never {
  throw new StateConflictError('Incomplete historical Supplier Bill evidence', 'INCOMPLETE_BILL_HISTORY');
}

async function historicalHeaders(tx: TezAccountTx, org: string, ids: string[]) {
  const { rows } = await tx.execute<Header>(sql`
    WITH history AS MATERIALIZED (
      SELECT b.id, b.organization_id, b.doc_type, b.total_minor::text AS total
      FROM supplier_bills b JOIN journal_entries j ON j.organization_id = b.organization_id AND j.id = b.journal_entry_id
      WHERE b.organization_id = ${org} AND b.id IN ${ids} AND b.doc_type IN ('VI','VC')
        AND j.source_entity_type = 'octal_history' AND j.source_entity_id = b.id AND j.status = 'posted'
        AND j.voucher_type = b.doc_type AND j.voucher_no = b.bill_number AND j.entry_date = b.bill_date
        AND current_setting('transaction_read_only') = 'on'
    )
    SELECT h.id, h.doc_type, h.total,
      to_regclass('imported.links') IS NOT NULL AND to_regclass('imported.movements') IS NOT NULL
      AND to_regclass('imported.discount_lines') IS NOT NULL AS available
    FROM history h
    WHERE NOT EXISTS (SELECT FROM inventory_cost_layers l WHERE l.organization_id = h.organization_id
      AND l.source_type = 'VI' AND l.source_id = h.id)
    AND NOT EXISTS (SELECT FROM purchase_bill_allocations a WHERE a.organization_id = h.organization_id AND a.bill_id = h.id)
    AND NOT EXISTS (SELECT FROM supplier_bill_expense_lines e WHERE e.organization_id = h.organization_id AND e.bill_id = h.id)
    AND NOT EXISTS (SELECT FROM cost_layer_consumptions c WHERE c.organization_id = h.organization_id
      AND c.consumer_type = 'VC' AND c.consumer_id = h.id)
  `);

  return rows;
}

async function historicalEvidence(tx: TezAccountTx, org: string, ids: string[], match?: SQL) {
  const { rows } = await tx.execute<Evidence>(sql`
    SELECT m.source_document AS bill_id, x.ordinal,
      products.id IS NOT NULL AND m.doc_type = b.doc_type AND m.journal_id = b.journal_entry_id
      AND m.effective_date = b.bill_date::date AND m.rate >= 0 AND m.rate * 100 = trunc(m.rate * 100)
      AND m.quantity * m.rate * 100 = m.value_minor AND count(*) OVER (PARTITION BY m.id) = 1 AS valid,
      (${match ?? sql`true`}) IS TRUE AS selected, products.code, m.title, m.value_minor::text AS amount,
      products.id AS product_id, m.quantity::text AS qty, (m.rate * 100)::bigint::text AS rate, NULL AS account_name
    FROM imported.movements m
    JOIN supplier_bills b ON b.id = m.source_document AND b.organization_id = m.organization_id
    LEFT JOIN products ON products.id = m.product_id AND products.organization_id = m.organization_id
    LEFT JOIN imported.links x ON x.organization_id = m.organization_id AND x.target_id = m.id
      AND x.dataset = 'history/purchase_lines' AND x.target_table = 'imported.movements' AND x.disposition IN ('imported','mapped')
    WHERE m.organization_id = ${org} AND m.source_document IN ${ids}
    UNION ALL
    SELECT d.bill_id, x.ordinal, a.id IS NOT NULL AND count(*) OVER (PARTITION BY d.id) = 1, ${!match}, a.code, d.memo, d.amount_minor::text,
      NULL, NULL, NULL, a.name
    FROM imported.discount_lines d
    LEFT JOIN accounts a ON a.id = d.account_id AND a.organization_id = d.organization_id
    LEFT JOIN imported.links x ON x.organization_id = d.organization_id AND x.target_id = d.id
      AND x.dataset = 'history/purchase_lines' AND x.target_table = 'imported.discount_lines' AND x.disposition IN ('imported','mapped')
    WHERE d.organization_id = ${org} AND d.bill_id IN ${ids}
    ORDER BY ordinal
  `);

  return rows;
}

export async function historicalBillItemsTx(tx: TezAccountTx, org: string, ids: string[], match?: SQL) {
  const items = new Map<string, HistoricalItem[]>();
  const headers = await historicalHeaders(tx, org, ids);

  if (!headers.length) {
    return items;
  }

  const totals = new Map<string, { sign: bigint; remaining: bigint; hasProduct: boolean }>();

  for (const header of headers) {
    if (!header.available) {
      incomplete();
    }

    items.set(header.id, []);
    totals.set(header.id, { sign: header.doc_type === 'VC' ? -1n : 1n, remaining: BigInt(header.total), hasProduct: false });
  }

  const rows = await historicalEvidence(tx, org, [...items.keys()], match);

  for (const row of rows) {
    const total = totals.get(row.bill_id);

    if (!total || !row.valid || row.ordinal === null) {
      incomplete();
    }

    const amount = BigInt(row.amount) * total.sign;
    const base = { code: row.code, product: row.title, amount };
    let item: HistoricalItem;

    if (row.product_id) {
      const qty = toMinor(row.qty, 4) * total.sign;

      if (qty <= 0n) {
        incomplete();
      }

      total.hasProduct = true;
      item = { ...base, productId: row.product_id, qty, unitCost: BigInt(row.rate) };
    } else {
      if (amount > 0n) {
        incomplete();
      }

      item = { ...base, productId: null, qty: null, accountName: row.account_name };
    }

    total.remaining -= amount;

    if (row.selected) {
      items.get(row.bill_id)?.push(item);
    }
  }

  for (const total of totals.values()) {
    if (!total.hasProduct || total.remaining !== 0n) {
      incomplete();
    }
  }

  return items;
}

export async function historicalBillDetail(tx: TezAccountTx, org: string, id: string) {
  const items = (await historicalBillItemsTx(tx, org, [id])).get(id);

  if (!items) {
    return;
  }

  return {
    lines: items.filter(item => item.productId !== null).map(item => ({
      productCode: item.code, productName: item.product, lotCode: '', qty: minorToNumber(item.qty, 4),
      unitCost: minorToNumber(item.unitCost), lineTotal: minorToNumber(item.amount),
      shelfExpiryDate: null, supplierWarrantyUntil: null,
    })),
    expenseLines: items.filter(item => item.productId === null).map(item => ({
      accountCode: item.code, accountName: item.accountName, description: item.product,
      amount: minorToNumber(item.amount), tax: 0,
    })),
  };
}
