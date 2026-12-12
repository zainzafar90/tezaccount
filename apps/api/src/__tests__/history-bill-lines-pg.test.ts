import { checkHistoricalStock } from './imported-stock.fixture.js';
import { eq, sql } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { createDb, supplierBills, withTenantTx } from '@tezaccount/db';
import { loadApiConfig } from '../config/env.js';
import { getAccountIdMapTx, postJournalInTx } from '../modules/ledger/journal-writer.js';
import { NOMINAL_CODES as codes } from '../modules/ledger/nominal-codes.js';
import { db, shop, today } from './workflow-shop.fixture.js';

const config = loadApiConfig();
const admin = createDb(config.databaseAdminUrl);

async function createEvidenceTables() {
  const role = sql.identifier(new URL(config.databaseUrl).username);

  await admin.execute(sql`
    CREATE SCHEMA imported;
    CREATE TABLE imported.movements(
      organization_id uuid, id uuid primary key, doc_type text, effective_date date, product_id uuid,
      source_document uuid, title text, quantity numeric(22,4), rate numeric(22,8), value_minor bigint, journal_id uuid,
      warehouse_id uuid, reference text
    );
    CREATE TABLE imported.discount_lines(
      organization_id uuid, id uuid primary key, bill_id uuid, account_id uuid, line_number integer, memo text, amount_minor bigint
    );
    CREATE TABLE imported.links(
      organization_id uuid, dataset text, ordinal integer, target_table text, target_id uuid, disposition text,
      primary key(organization_id, dataset, ordinal)
    );
    GRANT USAGE ON SCHEMA imported TO ${role};
    GRANT SELECT ON ALL TABLES IN SCHEMA imported TO ${role};
  `);
}

async function fixture() {
  const { orgId, request, supplierId, line: { productId } } = await shop();

  return withTenantTx(db, orgId, async tx => {
    const [native] = await tx.select().from(supplierBills).where(eq(supplierBills.organizationId, orgId));
    const accounts = await getAccountIdMapTx(tx, orgId);
    const discountAccount = accounts.get(codes.SUPPLIES_EXPENSE);

    if (!native?.branchId || !discountAccount) {
      throw new Error('Missing shop defaults');
    }

    const branchId = native.branchId;

    async function post(docType: 'VI' | 'VC') {
      const id = crypto.randomUUID();
      const credit = docType === 'VC';
      const totalMinor = credit ? 1000n : 2900n;
      const journal = await postJournalInTx(tx, {
        organizationId: orgId, branchId, voucherType: docType, entryDate: today,
        sourceEntityType: 'octal_history', sourceEntityId: id,
        lines: [
          { accountCode: codes.STOCK, productId, debitBaseMinor: credit ? 0n : 3000n, creditBaseMinor: credit ? totalMinor : 0n },
          { accountCode: codes.TRADE_CREDITORS, partyId: supplierId, partyType: 'supplier',
            debitBaseMinor: credit ? totalMinor : 0n, creditBaseMinor: credit ? 0n : totalMinor },
          ...credit ? [] : [{ accountCode: codes.SUPPLIES_EXPENSE, debitBaseMinor: 0n, creditBaseMinor: 100n }],
        ],
      });

      await tx.insert(supplierBills).values({
        organizationId: orgId, branchId, id, supplierId, billDate: today, dueDate: today, docType,
        billNumber: journal.voucherNo, journalEntryId: journal.id, totalMinor, subtotalMinor: totalMinor, balanceDueMinor: totalMinor,
      });

      return { id, journalId: journal.id, movement: crypto.randomUUID() };
    }

    const bill = await post('VI');
    const credit = await post('VC');

    return { bill, credit, request, native, orgId, productId, discountAccount };
  });
}

it.skipIf(!process.env.RUN_PG_TESTS)('reads linked historical Supplier Bills and Credits without duplicating posted amounts', async () => {
  const { request, bill, credit, native, orgId, productId, discountAccount } = await fixture();
  const discount = crypto.randomUUID();
  const otherOrg = crypto.randomUUID();
  const detail = (id: string) => request('purchases/bills/' + id + '/detail');
  const report = (presetName: string, filters = {}) => request('reports/run', {
    engineId: 'purchase_payables', presetName, fromDate: today, toDate: today, ...filters,
  });

  expect(await (await detail(native.id)).json()).toMatchObject({ lines: [{ qty: 12 }] });
  await createEvidenceTables();

  try {
    await admin.execute(sql`INSERT INTO imported.movements VALUES
      (${orgId}, ${bill.movement}, 'VI', ${today}, ${productId}, ${bill.id}, 'Historical title', 1.5, 20, 3000, ${bill.journalId}),
      (${orgId}, ${credit.movement}, 'VC', ${today}, ${productId}, ${credit.id}, 'Credit title', -0.5, 20, -1000, ${credit.journalId}),
      (${otherOrg}, gen_random_uuid(), 'VI', ${today}, ${productId}, ${bill.id}, 'Foreign', 5, 20, 10000, ${bill.journalId})`);
    await admin.execute(sql`INSERT INTO imported.discount_lines VALUES
      (${orgId}, ${discount}, ${bill.id}, ${discountAccount}, 2, 'Discount received', -100),
      (${otherOrg}, gen_random_uuid(), ${bill.id}, ${discountAccount}, 3, 'Foreign', -100)`);
    await admin.execute(sql`INSERT INTO imported.links VALUES
      (${orgId}, 'history/purchase_lines', 1, 'imported.movements', ${bill.movement}, 'imported'),
      (${orgId}, 'history/purchase_lines', 2, 'imported.discount_lines', ${discount}, 'imported'),
      (${orgId}, 'history/purchase_lines', 3, 'imported.movements', ${credit.movement}, 'mapped'),
      (${otherOrg}, 'history/purchase_lines', 1, 'imported.movements', ${bill.movement}, 'imported')`);

    expect(await (await detail(bill.id)).json()).toMatchObject({
      lines: [{ productCode: 'SKU1', productName: 'Historical title', qty: 1.5, unitCost: 20, lineTotal: 30, lotCode: '', shelfExpiryDate: null }],
      expenseLines: [{ accountCode: codes.SUPPLIES_EXPENSE, description: 'Discount received', amount: -1, tax: 0 }],
    });
    expect(await (await detail(credit.id)).json()).toMatchObject({
      lines: [{ qty: 0.5, unitCost: 20, lineTotal: 10, supplierWarrantyUntil: null }], expenseLines: [],
    });
    expect(await (await report('bills_products_summary', { productId })).json()).toMatchObject({
      report: { rows: [{ code: 'SKU1', count: 2, qty: 1, amount: 20 }] },
    });
    expect(await (await report('bills_products_summary', { productId: crypto.randomUUID() })).json()).toMatchObject({
      report: { rows: [] },
    });
    expect(await (await report('bills_detail')).json()).toMatchObject({
      report: { rows: expect.arrayContaining([expect.objectContaining({ product: 'Discount received', amount: -1 })]), totals: { total: 19 } },
    });
    await admin.execute(sql`INSERT INTO imported.links VALUES
      (${orgId}, 'history/purchase_lines', 4, 'imported.movements', ${bill.movement}, 'mapped')`);
    expect((await detail(bill.id)).status).toBe(409);
    await admin.execute(sql`DELETE FROM imported.links WHERE ordinal = 4`);
    await admin.execute(sql`UPDATE imported.movements SET rate = 20.001 WHERE id = ${bill.movement}`);
    expect((await detail(bill.id)).status).toBe(409);
    await admin.execute(sql`UPDATE imported.movements SET rate = 20 WHERE id = ${bill.movement}`);
    await admin.execute(sql`UPDATE imported.discount_lines SET amount_minor = -101 WHERE id = ${discount}`);
    expect((await report('bills_products_summary', { productId })).status).toBe(409);
    await admin.execute(sql`UPDATE imported.links SET disposition = 'blocked' WHERE target_id = ${credit.movement}`);
    expect((await detail(credit.id)).status).toBe(409);
    expect(await (await detail(native.id)).json()).toMatchObject({ lines: [{ qty: 12 }] });
    const result = await request('purchases/credits', {
      supplierId: native.supplierId, billId: bill.id, productId, creditDate: today, qty: 1, reason: 'Damaged in transit',
    });

    expect(result.status).toBe(409);
    expect(await result.text()).toContain('HISTORICAL_DOCUMENT_RESTRICTED');
  } finally {
    await admin.execute(sql`DROP TABLE imported.links, imported.movements, imported.discount_lines; DROP SCHEMA imported;`);
  }

  expect((await detail(bill.id)).status).toBe(409);
  expect(await (await detail(native.id)).json()).toMatchObject({ lines: [{ qty: 12 }] });
});

it.skipIf(!process.env.RUN_PG_TESTS)('combines dated movements with new activity without duplicating the cutoff pool', async () => {
  await createEvidenceTables();

  try {
    await checkHistoricalStock(admin);
  } finally {
    await admin.execute(sql`DROP TABLE imported.links, imported.movements, imported.discount_lines; DROP SCHEMA imported`);
  }
});
