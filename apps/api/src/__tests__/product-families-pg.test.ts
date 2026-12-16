import { describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { productFamilies, products, withTenantTx } from '@tezaccount/db';
import { generateProductFamily, groupProductFamily } from '../modules/masters/product-families.service.js';
import { assertTenantInvariants } from './tenant-invariants.oracle.js';
import { db, shop, today } from './workflow-shop.fixture.js';

describe.skipIf(!process.env.RUN_PG_TESTS)('Product Families', () => {
  it('generates SKUs with distinct prices across catalog, price lists, and Sales Invoices with idempotency', async () => {
    const { orgId, request, customerId, supplierId, past } = await shop();
    const payload = {
      name: 'Cotton Polo',
      options: [
        { name: 'Color', values: ['Red', 'Blue'] },
        { name: 'Size', values: ['S', 'XL'] },
      ],
      defaults: { productType: 'stock', warrantyCapPolicy: 'sale_relative', defaultCustomerWarrantyDays: 30 },
      items: [
        { code: 'POLO-RED-S', name: 'Cotton Polo — Red / S', optionValues: { color: 'red', size: 's' }, salePriceMajor: '1500', purchaseCostMajor: '800' },
        { code: 'POLO-RED-XL', name: 'Cotton Polo — Red / XL', optionValues: { Color: 'Red', Size: 'XL' }, salePriceMajor: '1800', purchaseCostMajor: '950' },
        { code: 'POLO-BLUE-S', name: 'Cotton Polo — Blue / S', optionValues: { Color: 'Blue', Size: 'S' }, salePriceMajor: '1550', purchaseCostMajor: '800' },
      ],
    };
    const key = crypto.randomUUID();
    const first = await request('masters/product-families/generate', payload, key);
    const replay = await request('masters/product-families/generate', payload, key);
    const conflict = await request('masters/product-families/generate', { ...payload, name: 'Other Polo' }, key);

    expect(first.status).toBe(201);
    expect(replay.status).toBe(201);
    expect(conflict.status).toBe(409);

    const created = (await first.json()) as {
      family: { id: string; name: string };
      products: Array<{ id: string; code: string; salePrice: number; optionValues: Record<string, string> }>;
    };
    const [smallId, xlId] = [created.products[0]?.id ?? '', created.products[1]?.id ?? ''];

    expect((await replay.json()) as { replayed: boolean }).toMatchObject({ replayed: true });
    expect(created.products.map((p) => [p.code, p.salePrice])).toEqual([
      ['POLO-RED-S', 1500], ['POLO-RED-XL', 1800], ['POLO-BLUE-S', 1550],
    ]);
    expect(created.products[0]?.optionValues).toEqual({ Color: 'Red', Size: 'S' });

    const billRes = await request('purchases/bills', {
      supplierId, billDate: past,
      lines: [
        { productId: smallId, qty: 5, unitCostMajor: '800', taxRatePct: 0, supplierWarrantyDays: 90 },
        { productId: xlId, qty: 5, unitCostMajor: '950', taxRatePct: 0, supplierWarrantyDays: 90 },
      ],
    });

    expect(billRes.status).toBe(201);

    const plRes = await request('inventory/price-lists', { name: 'Wholesale' });
    const pl = (await plRes.json()) as { priceList: { id: string } };

    expect((await request(`inventory/price-lists/${pl.priceList.id}/rates`, {
      items: [
        { productId: smallId, customPriceMajor: '1300' },
        { productId: xlId, customPriceMajor: '1650' },
      ],
    }, crypto.randomUUID(), 'PUT')).status).toBe(200);

    const invRes = await request('sales/invoices', {
      customerId, invoiceDate: today, priceListId: pl.priceList.id,
      lines: [{ productId: smallId, qty: 1, unitPriceMajor: '1300' }, { productId: xlId, qty: 1, unitPriceMajor: '1650' }],
    });

    expect(invRes.status).toBe(201);

    const filtered = (await (await request(`masters?entity=products&familyId=${created.family.id}`)).json()) as {
      products: Array<{ code: string; familyId: string; familyName: string }>;
    };

    expect(filtered.products).toHaveLength(3);
    expect(filtered.products[0]?.familyName).toBe('Cotton Polo');

    const dupMember = await request(`masters/product-families/${created.family.id}/actions`, {
      action: 'add_members',
      items: [{ code: 'POLO-DUP', name: 'Dup', optionValues: { Color: 'red', Size: 's' }, salePriceMajor: '1500' }],
    });

    expect(dupMember.status).toBe(409);

    const addVal = await request(`masters/product-families/${created.family.id}/actions`, {
      action: 'add_values', optionName: 'Size', values: ['XXL'],
    });

    expect(addVal.status).toBe(200);

    const addXxl = await request(`masters/product-families/${created.family.id}/actions`, {
      action: 'add_members',
      items: [{ code: 'POLO-RED-XXL', name: 'Cotton Polo — Red / XXL', optionValues: { Color: 'Red', Size: 'XXL' }, salePriceMajor: '2000' }],
    });

    expect(addXxl.status).toBe(200);

    const bulk = await request(`masters/product-families/${created.family.id}/actions`, {
      action: 'bulk_price', productIds: [smallId, xlId], salePriceMajor: '1750',
    });

    expect(bulk.status).toBe(200);

    const addAxis = await request(`masters/product-families/${created.family.id}/actions`, {
      action: 'add_option', optionName: 'Fit', values: ['Regular', 'Slim'], defaultValue: 'Regular',
    });

    expect(addAxis.status).toBe(200);

    const badRemove = await request(`masters/product-families/${created.family.id}/actions`, {
      action: 'remove_option', optionName: 'Size',
    });

    expect(badRemove.status).toBe(409);

    const okRemove = await request(`masters/product-families/${created.family.id}/actions`, {
      action: 'remove_option', optionName: 'Fit',
    });

    expect(okRemove.status).toBe(200);

    const detach = await request(`masters/product-families/${created.family.id}/actions`, {
      action: 'detach_member', productId: smallId,
    });

    expect(detach.status).toBe(200);

    const ungroup = await request(`masters/product-families/${created.family.id}/actions`, { action: 'ungroup' });

    expect(ungroup.status).toBe(200);

    const remainingFams = await withTenantTx(db, orgId, (tx) => tx.select().from(productFamilies));
    const keptProduct = await withTenantTx(db, orgId, (tx) => tx.select().from(products).where(eq(products.id, xlId)));

    expect(remainingFams).toHaveLength(0);
    expect(keptProduct[0]?.familyId).toBeNull();
    expect(keptProduct[0]?.optionValues).toBeNull();
    expect(keptProduct[0]?.salePriceMinor).toBe(175000n);
    await assertTenantInvariants(db, orgId, 'product families lifecycle');
  });

  it('enforces shared base UOM, blocks PATCH UOM drift, enforces cross-org FK/CHECK/RLS, and checks RBAC', async () => {
    const first = await shop();
    const other = await shop();
    const p2Res = await first.request('masters/products', {
      code: 'BAT-150', name: 'Battery 150Ah', salePriceMajor: '30000', productType: 'stock', warrantyCapPolicy: 'sale_relative',
    });
    const p2Id = ((await p2Res.json()) as { product: { id: string } }).product.id;
    const boxRes = await first.request('inventory/uoms', { code: 'BOX', name: 'Box' });
    const boxId = ((await boxRes.json()) as { uom: { id: string } }).uom.id;
    const pBoxRes = await first.request('masters/products', {
      code: 'BAT-BOX', name: 'Battery Box', baseUomId: boxId, salePriceMajor: '40000', productType: 'stock', warrantyCapPolicy: 'sale_relative',
    });
    const pBoxId = ((await pBoxRes.json()) as { product: { id: string } }).product.id;

    const mixedUom = await first.request('masters/product-families/group', {
      name: 'Mixed',
      options: [{ name: 'Cap', values: ['100', '200'] }],
      members: [
        { productId: first.line.productId, optionValues: { Cap: '100' } },
        { productId: pBoxId, optionValues: { Cap: '200' } },
      ],
    });

    expect(mixedUom.status).toBe(400);

    const grouped = await first.request('masters/product-families/group', {
      name: 'Tubular Battery',
      options: [{ name: 'Capacity', values: ['100Ah', '150Ah'] }],
      members: [
        { productId: first.line.productId, optionValues: { Capacity: '100Ah' } },
        { productId: p2Id, optionValues: { Capacity: '150Ah' } },
      ],
    });

    expect(grouped.status).toBe(201);

    const familyId = ((await grouped.json()) as { family: { id: string } }).family.id;
    const patchUom = await first.request(
      `masters/products/${first.line.productId}`, { baseUomId: boxId }, crypto.randomUUID(), 'PATCH'
    );

    expect(patchUom.status).toBe(409);

    await expect(withTenantTx(db, other.orgId, (tx) => tx.execute(
      sql`UPDATE products SET family_id = ${familyId}, option_values = '{"Capacity":"100Ah"}'::jsonb WHERE id = ${other.line.productId}`
    ))).rejects.toThrow();

    await expect(withTenantTx(db, first.orgId, (tx) => tx.execute(
      sql`UPDATE products SET option_values = NULL WHERE id = ${p2Id}`
    ))).rejects.toThrow();

    const otherList = (await (await other.request('masters/product-families')).json()) as { families: unknown[] };

    expect(otherList.families).toEqual([]);

    await expect(generateProductFamily(db, { organizationId: first.orgId, actorRole: 'clerk' }, {
      name: 'Denied',
      options: [{ name: 'Size', values: ['S'] }],
      defaults: { productType: 'stock', lowStockThreshold: 0, trackLots: true, trackSerials: false, trackShelfExpiry: false, warrantyCapPolicy: 'none', supplierWarrantyBufferDays: 0 },
      items: [{ code: 'DEN-S', name: 'Denied S', optionValues: { Size: 'S' } }],
    })).rejects.toThrow(/permission/);

    await expect(groupProductFamily(db, { organizationId: first.orgId, actorRole: 'clerk' }, {
      name: 'Denied Group',
      options: [{ name: 'Size', values: ['S'] }],
      members: [{ productId: pBoxId, optionValues: { Size: 'S' } }],
    })).rejects.toThrow(/permission/);
  });
});
