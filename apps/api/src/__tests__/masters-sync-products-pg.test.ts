import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { adminDb, db, shop, today } from './workflow-shop.fixture.js';

interface SyncedProduct {
  id: string;
  code: string;
  name: string;
  familyId: string | null;
  familyName: string | null;
  optionValues: Record<string, string> | null;
  purchaseCost: number;
  stockOnHand: number;
  lots: Array<{ id: string; lotCode: string; qtyRemaining: number; supplierWarrantyUntil: string | null }>;
  status: string;
}

interface ProductSyncResponse {
  type: 'products';
  full: boolean;
  hasMore: boolean;
  nextCursorId: string | null;
  serverTime: string;
  items: SyncedProduct[];
}

describe.skipIf(!process.env.RUN_PG_TESTS)('GET /api/masters/sync products delta sync (PostgreSQL)', () => {
  it('syncs products with lots, stock/family/status deltas, cost masking, and branch-scoped stock', async () => {
    const s1 = await shop();
    const productId = s1.line.productId;

    const famRes = await s1.request('masters/product-families/generate', {
      name: 'Cotton Polo',
      options: [{ name: 'Size', values: ['M'] }],
      defaults: { productType: 'stock', trackLots: true },
      items: [{
        code: 'POLO-M', name: 'Cotton Polo — M', optionValues: { Size: 'M' },
        salePriceMajor: '1500', purchaseCostMajor: '900',
      }],
    });

    expect(famRes.status).toBe(201);

    const famBody = (await famRes.json()) as { family: { id: string }; products: Array<{ id: string }> };
    const famId = famBody.family.id;
    const famProdId = famBody.products[0]?.id ?? '';

    const fullRes = await s1.request('masters/sync?type=products&limit=100');

    expect(fullRes.status).toBe(200);

    const full = (await fullRes.json()) as ProductSyncResponse;
    const baseProd = full.items.find((p) => p.id === productId);
    const famProd = full.items.find((p) => p.id === famProdId);

    expect(full.full).toBe(true);
    expect(baseProd?.stockOnHand).toBe(12);
    expect(baseProd?.purchaseCost).toBe(200);
    expect(baseProd?.lots.length).toBeGreaterThan(0);
    expect(baseProd?.lots[0]?.qtyRemaining).toBe(12);
    expect(famProd?.familyId).toBe(famId);
    expect(famProd?.familyName).toBe('Cotton Polo');
    expect(famProd?.optionValues).toEqual({ Size: 'M' });

    /* Restricted actor with hideCostAndMargin never sees purchaseCost */
    const maskedApp = createApp({
      db, adminDb,
      resolveSession: async () => ({
        organizationId: s1.orgId, actorId: crypto.randomUUID(), actorRole: 'viewer',
        isOrgAdmin: false, canOverrideWarranty: false, hideCostAndMargin: true,
        permissions: { products: ['view'] },
      }),
    });
    const maskedRes = await maskedApp.request('/api/masters/sync?type=products&limit=100');
    const masked = (await maskedRes.json()) as ProductSyncResponse;

    expect(masked.items.find((p) => p.id === productId)?.purchaseCost).toBe(0);

    /* Selling stock emits product delta with updated stockOnHand and lots */
    const afterFullCursor = encodeURIComponent(full.serverTime);
    const invRes = await s1.request('sales/invoices', {
      customerId: s1.customerId, invoiceDate: today, lines: [{ productId, qty: 4, unitPriceMajor: '1000' }],
    });

    expect(invRes.status).toBe(201);

    const saleDelta = (await (await s1.request(`masters/sync?type=products&updatedAfter=${afterFullCursor}`)).json()) as ProductSyncResponse;
    const afterSale = saleDelta.items.find((p) => p.id === productId);

    expect(saleDelta.full).toBe(false);
    expect(afterSale?.stockOnHand).toBe(8);
    expect(afterSale?.lots[0]?.qtyRemaining).toBe(8);

    /* Renaming a Product Family emits member deltas */
    const renameRes = await s1.request(`masters/product-families/${famId}/actions`, { action: 'rename_family', name: 'Pique Polo' });

    expect(renameRes.status).toBe(200);

    const renameDelta = (await (await s1.request(`masters/sync?type=products&updatedAfter=${encodeURIComponent(saleDelta.serverTime)}`)).json()) as ProductSyncResponse;

    expect(renameDelta.items.find((p) => p.id === famProdId)?.familyName).toBe('Pique Polo');

    /* Deactivating a Product emits an inactive tombstone */
    const deactivateRes = await s1.request(`masters/products/${famProdId}`, { status: 'inactive' }, crypto.randomUUID(), 'PATCH');

    expect(deactivateRes.status).toBe(200);

    const tombstoneDelta = (await (await s1.request(`masters/sync?type=products&updatedAfter=${encodeURIComponent(renameDelta.serverTime)}`)).json()) as ProductSyncResponse;

    expect(tombstoneDelta.items.find((p) => p.id === famProdId)?.status).toBe('inactive');

    /* Branch header scopes stockOnHand and lots to that Branch's main warehouse */
    const branchRes = await s1.request('organization/branches', { code: 'BR2', name: 'Outlet Two' });

    expect(branchRes.status).toBe(201);

    const branchId = ((await branchRes.json()) as { branch: { id: string } }).branch.id;
    const branchFullRes = await s1.request('masters/sync?type=products&limit=100', undefined, crypto.randomUUID(), 'GET', branchId);

    expect(branchFullRes.status).toBe(200);

    const branchFull = (await branchFullRes.json()) as ProductSyncResponse;
    const branchProd = branchFull.items.find((p) => p.id === productId);

    expect(branchProd?.stockOnHand).toBe(0);
    expect(branchProd?.lots).toEqual([]);

    const adjRes = await s1.request(
      'inventory/adjustments',
      { direction: 'in', date: today, productId, qty: 3, unitCostMajor: '200', reference: 'BR2-INIT' },
      crypto.randomUUID(),
      'POST',
      branchId
    );

    expect(adjRes.status).toBe(201);

    const branchDeltaRes = await s1.request(
      `masters/sync?type=products&updatedAfter=${encodeURIComponent(branchFull.serverTime)}`,
      undefined,
      crypto.randomUUID(),
      'GET',
      branchId
    );
    const branchDelta = (await branchDeltaRes.json()) as ProductSyncResponse;
    const branchUpdated = branchDelta.items.find((p) => p.id === productId);

    expect(branchUpdated?.stockOnHand).toBe(3);
    expect(branchUpdated?.lots[0]?.qtyRemaining).toBe(3);
  });
});
