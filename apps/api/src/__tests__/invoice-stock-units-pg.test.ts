import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import type { JournalLineInput } from '@tezaccount/accounting-core';
import {
  accounts, businessUnits, inventoryCostLayers, invoiceUnitSlices, journalLines,
  purchaseOrderLines, supplierBills, withTenantTx,
} from '@tezaccount/db';
import { resolveTenantDefaultsTx } from '../infra/tenant-context.js';
import { postJournalInTx } from '../modules/ledger/journal-writer.js';
import { NOMINAL_CODES as codes } from '../modules/ledger/nominal-codes.js';
import { createDualClockLotsAndLayersTx } from '../modules/purchases/purchase-stock.js';
import { assertTenantInvariants } from './tenant-invariants.oracle.js';
import { db, shop, today } from './workflow-shop.fixture.js';

async function seedLegacyBill(params: {
  orgId: string;
  supplierId: string;
  unitId: string;
  date: string;
  billNumber: string;
  stockLines: JournalLineInput[];
  items: Array<{ productId: string; qty: number; unitCostMinor: bigint }>;
}) {
  return withTenantTx(db, params.orgId, async tx => {
    const defaults = await resolveTenantDefaultsTx(tx, params.orgId);
    const totalMinor = params.items.reduce((sum, item) => sum + BigInt(item.qty) * item.unitCostMinor, 0n);
    const billId = crypto.randomUUID();
    const journal = await postJournalInTx(tx, {
      organizationId: params.orgId, branchId: defaults.branchId, voucherType: 'VI', voucherNo: params.billNumber,
      entryDate: params.date, sourceEntityType: 'supplier_bill', sourceEntityId: billId,
      lines: [
        ...params.stockLines,
        {
          accountCode: codes.TRADE_CREDITORS, partyType: 'supplier', partyId: params.supplierId,
          businessUnitId: params.unitId, debitBaseMinor: 0n, creditBaseMinor: totalMinor,
        },
      ],
    });

    await tx.insert(supplierBills).values({
      id: billId, organizationId: params.orgId, branchId: defaults.branchId, docType: 'VI',
      billNumber: params.billNumber, supplierId: params.supplierId, billDate: params.date, dueDate: params.date,
      subtotalTxnMinor: totalMinor, totalTxnMinor: totalMinor, balanceDueTxnMinor: totalMinor,
      subtotalMinor: totalMinor, totalMinor, balanceDueMinor: totalMinor, status: 'approved', journalEntryId: journal.id,
    });
    await tx.insert(invoiceUnitSlices).values({
      organizationId: params.orgId, documentType: 'VI', documentId: billId, businessUnitId: params.unitId,
      originalTxnMinor: totalMinor, remainingTxnMinor: totalMinor, originalAmountMinor: totalMinor, remainingAmountMinor: totalMinor,
    });
    await createDualClockLotsAndLayersTx(tx, {
      organizationId: params.orgId, warehouseId: defaults.mainWarehouseId, supplierId: params.supplierId,
      sourceType: 'VI', sourceId: billId, receivedDate: params.date,
      lines: params.items.map((item, idx) => ({
        productId: item.productId, businessUnitId: params.unitId, isStock: true, qty: item.qty,
        unitCostMinor: item.unitCostMinor, lineSubTxn: BigInt(item.qty) * item.unitCostMinor,
        lineSub: BigInt(item.qty) * item.unitCostMinor, lotCode: `${params.billNumber}-L${idx + 1}`,
        mfgDate: null, shelfExpiryDate: null, supplierWarrantyUntil: null,
      })),
    });

    return billId;
  });
}

describe.skipIf(!process.env.RUN_PG_TESTS)('Sales Invoice Stock by receiving Business Unit', () => {
  it.each(['Supplier Bill', 'split Supplier Bill', 'Goods Receipt Note'])('clears every lot from a %s while billing in B', async source => {
    const { request, orgId, customerId, supplierId, past } = await shop();
    const [unitA] = await withTenantTx(db, orgId, tx => tx.select().from(businessUnits));
    const unit = async (code: string, priorityRank: number) => {
      const added = await request('masters/business-units', { code, name: 'Unit ' + code, priorityRank });

      return (await added.json() as { businessUnit: { id: string } }).businessUnit.id;
    };
    const unitB = await unit('B', 2);
    const unitC = source === 'split Supplier Bill' ? await unit('C', 3) : null;
    const created = await request('masters/products', {
      code: 'SKU2', name: 'Adapter', productType: 'stock', defaultBusinessUnitId: unitA?.id,
      purchaseCostMajor: '100', salePriceMajor: '300',
    });
    const { product } = await created.json() as { product: { id: string } };
    const productId = product.id;
    const lines = [{ productId, qty: 2, unitCostMajor: '100' }];

    if (source === 'Goods Receipt Note') {
      const order = await request('purchases/orders', { supplierId, orderDate: past, lines });

      expect(order.status, await order.clone().text()).toBe(201);
      const { purchaseOrder } = await order.json() as { purchaseOrder: { id: string } };
      const [line] = await withTenantTx(db, orgId, tx => tx.select().from(purchaseOrderLines));
      const received = await request('purchases/goods-receipts', {
        supplierId, sourcePoId: purchaseOrder.id, receiptDate: past,
        lines: [{ orderLineId: line?.id, expectedReceived: 0, qty: 2 }],
      });

      expect(received.status, await received.clone().text()).toBe(201);
    } else {
      const bill = await request('purchases/bills', {
        supplierId, billDate: past,
        lines: unitC ? [...lines, { productId, businessUnitId: unitC, qty: 1, unitCostMajor: '80.05' }] : lines,
      });

      expect(bill.status, await bill.clone().text()).toBe(201);
    }

    const layers = () => withTenantTx(db, orgId, tx => tx.select().from(inventoryCostLayers)
      .where(eq(inventoryCostLayers.productId, productId)));
    const first = (await layers()).find(row => Number(row.qtyInBase) === 2);
    const freight = await request('manufacturing/landed-costs', {
      date: today, reference: 'Freight', totalChargesMajor: '20', targetCostLayerIds: [first?.id],
    });

    expect(freight.status, await freight.clone().text()).toBe(201);
    const invoice = await request('sales/invoices', {
      customerId, invoiceDate: today,
      lines: [{ productId, businessUnitId: unitB, qty: unitC ? 3 : 2, unitPriceMajor: '300' }],
    });

    expect(invoice.status, await invoice.clone().text()).toBe(201);
    expect((await layers()).every(layer => layer.remainingCostMinor === 0n)).toBe(true);
    const postings = await withTenantTx(db, orgId, tx => tx.select({
      code: accounts.code, unit: journalLines.businessUnitId, debit: journalLines.debitBaseMinor, credit: journalLines.creditBaseMinor,
    }).from(journalLines).innerJoin(accounts, eq(journalLines.accountId, accounts.id))
      .where(eq(journalLines.productId, productId)));
    const stock = postings.filter(row => row.code === codes.STOCK);
    const net = (unit: string | undefined | null) => stock.filter(row => row.unit === unit)
      .reduce((sum, row) => sum + row.debit - row.credit, 0n);

    expect(postings.filter(row => row.code === codes.COGS)).toMatchObject([{ unit: unitB, debit: unitC ? 30005n : 22000n }]);
    expect(stock.filter(row => row.credit > 0n)).toHaveLength(unitC ? 2 : 1);
    expect([net(unitA?.id), net(unitB), net(unitC)]).toEqual([0n, 0n, 0n]);
    await assertTenantInvariants(db, orgId);
  });

  it('falls back to the line Business Unit for consolidated unattributed legacy Supplier Bills', async () => {
    const { request, orgId, customerId, supplierId, past } = await shop();
    const [unitA] = await withTenantTx(db, orgId, tx => tx.select().from(businessUnits));
    const unitBRes = await request('masters/business-units', { code: 'B', name: 'Unit B', priorityRank: 2 });
    const unitB = ((await unitBRes.json()) as { businessUnit: { id: string } }).businessUnit.id;
    const makeSku = async (code: string) => {
      const res = await request('masters/products', {
        code, name: 'Legacy ' + code, productType: 'stock', defaultBusinessUnitId: unitA?.id,
        purchaseCostMajor: '100', salePriceMajor: '300',
      });

      return ((await res.json()) as { product: { id: string } }).product.id;
    };
    const [sellSku, returnSku] = await Promise.all([makeSku('LEG-1'), makeSku('LEG-2')]);
    const billId = await seedLegacyBill({
      orgId, supplierId, unitId: unitA?.id ?? '', date: past, billNumber: 'LEG-264',
      stockLines: [{ accountCode: codes.STOCK, debitBaseMinor: 30000n, creditBaseMinor: 0n }],
      items: [
        { productId: sellSku, qty: 2, unitCostMinor: 10000n },
        { productId: returnSku, qty: 1, unitCostMinor: 10000n },
      ],
    });
    const [sellLayer] = await withTenantTx(db, orgId, tx => tx.select().from(inventoryCostLayers)
      .where(eq(inventoryCostLayers.productId, sellSku)));
    const freight = await request('manufacturing/landed-costs', {
      date: today, reference: 'Freight', totalChargesMajor: '20', targetCostLayerIds: [sellLayer?.id],
    });

    expect(freight.status, await freight.clone().text()).toBe(201);
    const invoice = await request('sales/invoices', {
      customerId, invoiceDate: today, lines: [{ productId: sellSku, businessUnitId: unitB, qty: 2, unitPriceMajor: '300' }],
    });

    expect(invoice.status, await invoice.clone().text()).toBe(201);
    const credit = await request('purchases/credits', {
      supplierId, billId, productId: returnSku, creditDate: today, qty: 1, reason: 'Damaged',
    });

    expect(credit.status, await credit.clone().text()).toBe(201);
    const remaining = await withTenantTx(db, orgId, tx => tx.select().from(inventoryCostLayers)
      .where(eq(inventoryCostLayers.sourceId, billId)));

    expect(remaining.every(layer => layer.remainingCostMinor === 0n)).toBe(true);
    await assertTenantInvariants(db, orgId);
  });

  it('still rejects an ambiguous split legacy Supplier Bill without lot unit metadata', async () => {
    const { request, orgId, customerId, supplierId, past } = await shop();
    const [unitA] = await withTenantTx(db, orgId, tx => tx.select().from(businessUnits));
    const unitBRes = await request('masters/business-units', { code: 'B', name: 'Unit B', priorityRank: 2 });
    const unitB = ((await unitBRes.json()) as { businessUnit: { id: string } }).businessUnit.id;
    const skuRes = await request('masters/products', {
      code: 'AMB-1', name: 'Ambiguous', productType: 'stock', defaultBusinessUnitId: unitA?.id,
      purchaseCostMajor: '100', salePriceMajor: '300',
    });
    const productId = ((await skuRes.json()) as { product: { id: string } }).product.id;

    await seedLegacyBill({
      orgId, supplierId, unitId: unitA?.id ?? '', date: past, billNumber: 'AMB-264',
      stockLines: [
        { accountCode: codes.STOCK, productId, businessUnitId: unitA?.id, debitBaseMinor: 10000n, creditBaseMinor: 0n },
        { accountCode: codes.STOCK, productId, businessUnitId: unitB, debitBaseMinor: 10000n, creditBaseMinor: 0n },
      ],
      items: [{ productId, qty: 2, unitCostMinor: 10000n }],
    });
    const invoice = await request('sales/invoices', {
      customerId, invoiceDate: today, lines: [{ productId, businessUnitId: unitB, qty: 1, unitPriceMajor: '300' }],
    });

    expect(invoice.status).toBe(409);
    expect(await invoice.json()).toMatchObject({
      error: 'Cannot identify the receiving Business Unit for this earlier Supplier Bill',
    });
  });
});
