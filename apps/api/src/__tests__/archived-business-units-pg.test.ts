import { describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { businessUnits, warehouses, withTenantTx } from '@tezaccount/db';
import { NOMINAL_CODES } from '../modules/ledger/nominal-codes.js';
import { goodsReceiptFixture, receivedBill } from './goods-receipt.fixture.js';
import { adminDb, db, shop, today } from './workflow-shop.fixture.js';

describe.skipIf(!process.env.RUN_PG_TESTS)('Archived Business Unit write guards and historical completions', () => {
  it('blocks archiving default or last active unit under concurrency and rejects new writes on archived units', async () => {
    const { orgId, customerId, supplierId, line, request } = await shop();
    const [defaultUnit] = await withTenantTx(db, orgId, (tx) => tx.select({ id: businessUnits.id })
      .from(businessUnits).where(eq(businessUnits.isDefault, true)).limit(1));

    expect(defaultUnit).toBeTruthy();
    expect(await (await request(`masters/business-units/${defaultUnit?.id}`, { status: 'inactive' }, crypto.randomUUID(), 'PATCH')).json())
      .toMatchObject({ ok: false, code: 'CANNOT_ARCHIVE_DEFAULT_UNIT' });
    expect(await (await request(`masters/business-units/${defaultUnit?.id}`, { isDefault: false, status: 'inactive' }, crypto.randomUUID(), 'PATCH')).json())
      .toMatchObject({ ok: false, code: 'CANNOT_ARCHIVE_DEFAULT_UNIT' });

    const { businessUnit: extra } = await (await request('masters/business-units', {
      code: 'SUNSET', name: 'Sunset Division', colorHex: '#2563EB', priorityRank: 50, isDefault: false,
    })).json() as { businessUnit: { id: string } };
    const { product: sunsetProd } = await (await request('masters/products', {
      code: 'SUN-1', name: 'Sunset Item', defaultBusinessUnitId: extra.id, productType: 'stock',
      purchaseCostMajor: '100', salePriceMajor: '500',
    })).json() as { product: { id: string } };
    const { warehouse: altWh } = await (await request('inventory/warehouses', { code: 'WH2', name: 'Second Warehouse' })).json() as { warehouse: { id: string } };
    const [mainWh] = await withTenantTx(db, orgId, (tx) => tx.select({ id: warehouses.id })
      .from(warehouses).where(eq(warehouses.isDefault, true)).limit(1));

    expect((await request('purchases/bills', {
      supplierId, billDate: today, lines: [{ productId: sunsetProd.id, qty: 5, unitCostMajor: '100', taxRatePct: 0 }],
    })).status).toBe(201);

    const { document: openQuote } = await (await request('sales/pipeline', {
      docType: 'SQ', customerId, docDate: today, lines: [{ productId: sunsetProd.id, businessUnitId: extra.id, qty: 1, unitPriceMajor: '500' }],
    })).json() as { document: { id: string } };
    const { document: dispatchedSo } = await (await request('sales/pipeline', {
      docType: 'SO', customerId, docDate: today, lines: [{ productId: sunsetProd.id, businessUnitId: extra.id, qty: 1, unitPriceMajor: '500' }],
    })).json() as { document: { id: string } };

    expect((await request(`sales/orders/${dispatchedSo.id}/dispatch`, { docDate: today })).status).toBe(201);
    expect((await request(`masters/business-units/${extra.id}`, { status: 'inactive' }, crypto.randomUUID(), 'PATCH')).status).toBe(200);

    expect((await request(`masters/products/${sunsetProd.id}`, { name: 'Sunset Item Renamed' }, crypto.randomUUID(), 'PATCH')).status).toBe(200);
    expect(await (await request('sales/pipeline', {
      docType: 'SQ', customerId, docDate: today, lines: [{ productId: line.productId, businessUnitId: extra.id, qty: 1, unitPriceMajor: '1000' }],
    })).json()).toMatchObject({ ok: false, code: 'ARCHIVED_BUSINESS_UNIT' });
    expect(await (await request(`sales/quotes/${openQuote.id}/convert`, {})).json()).toMatchObject({ ok: false, code: 'ARCHIVED_BUSINESS_UNIT' });
    expect(await (await request('sales/orders', {
      customerId, docDate: today, lines: [{ productId: sunsetProd.id, qty: 1, unitPriceMajor: '500' }],
    })).json()).toMatchObject({ ok: false, code: 'ARCHIVED_BUSINESS_UNIT' });
    expect(await (await request('banking/vouchers', {
      docType: 'EP', voucherDate: today, bankAccountCode: NOMINAL_CODES.CASH_ON_HAND, offsetAccountCode: NOMINAL_CODES.OPERATING_EXPENSE,
      amountMajor: '50', memo: 'Archived unit expense', businessUnitId: extra.id,
    })).json()).toMatchObject({ ok: false, code: 'ARCHIVED_BUSINESS_UNIT' });
    expect(await (await request('tax/wht-payments', {
      paymentDate: today, taxPeriod: today.slice(0, 7), cprNumber: 'CPR-ARCH-1', bankAccountCode: NOMINAL_CODES.CASH_ON_HAND,
      amountMajor: '50', businessUnitId: extra.id,
    })).json()).toMatchObject({ ok: false, code: 'ARCHIVED_BUSINESS_UNIT' });
    expect(await (await request('inventory/adjustments', {
      direction: 'in', productId: sunsetProd.id, date: today, qty: 1, unitCostMajor: '100',
    })).json()).toMatchObject({ ok: false, code: 'ARCHIVED_BUSINESS_UNIT' });
    expect(await (await request('inventory/transfers', {
      fromWarehouseId: mainWh?.id, toWarehouseId: altWh.id, productId: sunsetProd.id, qty: 1, transferDate: today,
    })).json()).toMatchObject({ ok: false, code: 'ARCHIVED_BUSINESS_UNIT' });
    expect(await (await request('recurring/templates', {
      templateType: 'EP', name: 'Archived Rec', pattern: 'monthly', intervalCount: 1, nextRunDate: today, processAsDraft: false,
      payload: { bankAccountCode: NOMINAL_CODES.CASH_ON_HAND, offsetAccountCode: NOMINAL_CODES.OPERATING_EXPENSE, amountMajor: '10', businessUnitId: extra.id },
    })).json()).toMatchObject({ ok: false, code: 'ARCHIVED_BUSINESS_UNIT' });
    expect(await (await request('purchases/credits', {
      supplierId, creditDate: today, productId: sunsetProd.id, qty: 1, reason: 'Standalone credit', businessUnitId: extra.id,
    })).json()).toMatchObject({ ok: false, code: 'ARCHIVED_BUSINESS_UNIT' });
    expect(await (await request('purchases/credits', {
      supplierId, creditDate: today, productId: sunsetProd.id, qty: 1, reason: 'Archived lot via active unit', businessUnitId: defaultUnit?.id,
    })).json()).toMatchObject({ ok: false, code: 'ARCHIVED_BUSINESS_UNIT' });
    expect(await (await request('fx/revalue', {
      revaluationDate: today, accountCode: NOMINAL_CODES.CURRENT_BANK, currencyCode: 'USD',
      foreignBalanceMajor: 100, closingRate: 280, businessUnitId: extra.id,
    })).json()).toMatchObject({ ok: false, code: 'ARCHIVED_BUSINESS_UNIT' });
    expect((await request(`sales/orders/${dispatchedSo.id}/invoice`, { invoiceDate: today })).status).toBe(201);

    /* Overlapped archive lock blocks writer until commit */
    const { businessUnit: lockUnit } = await (await request('masters/business-units', {
      code: 'LOCKU', name: 'Locked Division', colorHex: '#0F766E', priorityRank: 60, isDefault: false,
    })).json() as { businessUnit: { id: string } };
    let releaseArchiver: () => void = () => {};
    let markLocked: (pid: number) => void = () => {};
    const lockedPid = new Promise<number>((resolve) => {
      markLocked = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      releaseArchiver = resolve;
    });
    const archiverTx = withTenantTx(db, orgId, async (tx) => {
      const pidRes = await tx.execute(sql`SELECT pg_backend_pid()::int AS pid`);
      const pid = Number((pidRes.rows as Array<{ pid: number }>)[0]?.pid ?? 0);

      await tx.select({ id: businessUnits.id }).from(businessUnits).where(eq(businessUnits.id, lockUnit.id)).for('no key update');
      await tx.update(businessUnits).set({ status: 'inactive' }).where(eq(businessUnits.id, lockUnit.id));
      markLocked(pid);
      await gate;
    });

    const archiverPid = await lockedPid;
    const writerPromise = Promise.resolve(request('banking/vouchers', {
      docType: 'EP', voucherDate: today, bankAccountCode: NOMINAL_CODES.CASH_ON_HAND, offsetAccountCode: NOMINAL_CODES.OPERATING_EXPENSE,
      amountMajor: '25', memo: 'Blocked by lock', businessUnitId: lockUnit.id,
    }));
    let observedBlocked = false;

    try {
      for (let i = 0; i < 40; i += 1) {
        const res = await adminDb.execute(
          sql`SELECT count(*)::int AS blocked FROM pg_stat_activity WHERE datname = current_database() AND ${archiverPid} = ANY(pg_blocking_pids(pid))`
        );

        if (Number((res.rows as Array<{ blocked: number }>)[0]?.blocked ?? 0) > 0) {
          observedBlocked = true;
          break;
        }

        await new Promise((resolve) => setTimeout(resolve, 15));
      }
    } finally {
      releaseArchiver();
      await archiverTx;
    }

    expect(observedBlocked).toBe(true);
    expect(await (await writerPromise).json()).toMatchObject({ ok: false, code: 'ARCHIVED_BUSINESS_UNIT' });

    /* Concurrent archive leaves one active division */
    const race = await shop();
    const { businessUnit: unitB } = await (await race.request('masters/business-units', {
      code: 'RACE', name: 'Race Division', colorHex: '#2563EB', priorityRank: 2, isDefault: false,
    })).json() as { businessUnit: { id: string } };
    const [unitA] = await withTenantTx(db, race.orgId, (tx) => tx.select({ id: businessUnits.id })
      .from(businessUnits).where(eq(businessUnits.isDefault, true)).limit(1));

    await withTenantTx(db, race.orgId, (tx) => tx.update(businessUnits).set({ isDefault: false }).where(eq(businessUnits.organizationId, race.orgId)));
    const [r1, r2] = await Promise.all([
      race.request(`masters/business-units/${unitA?.id}`, { status: 'inactive' }, crypto.randomUUID(), 'PATCH'),
      race.request(`masters/business-units/${unitB.id}`, { status: 'inactive' }, crypto.randomUUID(), 'PATCH'),
    ]);
    const bodies = await Promise.all([r1.json(), r2.json()]) as Array<{ ok?: boolean; code?: string }>;
    const statuses = [r1.status, r2.status].sort();

    expect(statuses).toEqual([200, 400]);
    expect(bodies.some((b) => b.code === 'CANNOT_ARCHIVE_LAST_UNIT')).toBe(true);
  });

  it('allows billing an already-received Goods Receipt Note even if its Business Unit was later archived', async () => {
    const f = await goodsReceiptFixture();
    const grnBill = await receivedBill(await f.post('goods-receipts', f.receive(3)), f, 3);

    await withTenantTx(db, f.organizationId, (tx) => tx.update(businessUnits)
      .set({ status: 'inactive' }).where(eq(businessUnits.organizationId, f.organizationId)));

    const billed = await f.post('bills', grnBill);

    expect(billed.status, await billed.clone().text()).toBe(201);
  });

  it('rejects standalone supplier credit consuming a zero-minor-unit fractional split from an archived division', async () => {
    const { orgId, supplierId, past, request } = await shop();
    const [defaultUnit] = await withTenantTx(db, orgId, (tx) => tx.select({ id: businessUnits.id })
      .from(businessUnits).where(eq(businessUnits.isDefault, true)).limit(1));
    const { businessUnit: archived } = await (await request('masters/business-units', {
      code: 'FRAC', name: 'Fractional Division', colorHex: '#2563EB', priorityRank: 40, isDefault: false,
    })).json() as { businessUnit: { id: string } };
    const { product } = await (await request('masters/products', {
      code: 'FRAC-1', name: 'Fractional Item', defaultBusinessUnitId: defaultUnit?.id, productType: 'stock',
      purchaseCostMajor: '1', salePriceMajor: '5',
    })).json() as { product: { id: string } };

    expect((await request('purchases/bills', {
      supplierId, billDate: past, lines: [{ productId: product.id, businessUnitId: defaultUnit?.id, qty: 1, unitCostMajor: '1', taxRatePct: 0 }],
    })).status).toBe(201);
    expect((await request('purchases/bills', {
      supplierId, billDate: today, lines: [{ productId: product.id, businessUnitId: archived.id, qty: 1, unitCostMajor: '1', taxRatePct: 0 }],
    })).status).toBe(201);
    expect((await request(`masters/business-units/${archived.id}`, { status: 'inactive' }, crypto.randomUUID(), 'PATCH')).status).toBe(200);

    const credit = await request('purchases/credits', {
      supplierId, creditDate: today, productId: product.id, qty: 1.001, reason: 'Zero-cost archived split', businessUnitId: defaultUnit?.id,
    });

    expect(credit.status).toBe(400);
    expect(await credit.json()).toMatchObject({ ok: false, code: 'ARCHIVED_BUSINESS_UNIT' });
  });
});
