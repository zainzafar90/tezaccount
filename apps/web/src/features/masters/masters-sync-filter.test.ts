import { describe, expect, it } from 'vitest';
import type { SearchPartyHit, SearchProductHit } from './masters-search.api';
import { filterSyncedParties, filterSyncedProducts, mergeSyncDelta, paginateSyncedProducts } from './masters-sync-filter';

const p1: SearchPartyHit = { id: 'c1', accountNumber: '1046', businessName: 'Umair (Alarab Mobiles)', phone: '03001112222', termDays: 30, status: 'active' };
const p2: SearchPartyHit = { id: 'c2', accountNumber: '1004', businessName: 'Aladin Repair Lab', phone: '03219998888', termDays: 0, status: 'active' };
const p3: SearchPartyHit = { id: 'c3', accountNumber: '2010', businessName: 'Bismillah Traders', phone: '03331234567', termDays: 15, status: 'active' };
const PARTIES: SearchPartyHit[] = [p1, p2, p3];

describe('masters-sync-filter', () => {
  it('merges full snapshots and applies incremental upserts and inactive tombstones', () => {
    const initial = mergeSyncDelta([], [...PARTIES, { ...p1, id: 'c4', status: 'inactive' }], true);

    expect(initial.map((p) => p.id)).toEqual(['c1', 'c2', 'c3']);

    const afterDelta = mergeSyncDelta(
      initial,
      [
        { ...p2, businessName: 'Al-Madina Updated' },
        { ...p3, status: 'inactive' },
        { id: 'c5', accountNumber: '3001', businessName: 'New Shop', phone: '', termDays: 0, status: 'active' },
      ],
      false
    );

    expect(afterDelta.map((p) => p.id).sort()).toEqual(['c1', 'c2', 'c5']);
    expect(afterDelta.find((p) => p.id === 'c2')?.businessName).toBe('Al-Madina Updated');
  });

  it('ranks exact account number, name prefix, and multi-token matches identically to backend search', () => {
    const byAla = filterSyncedParties(PARTIES, 'ala');

    expect(byAla.total).toBe(2);
    expect(byAla.items[0]?.id).toBe('c2');
    expect(byAla.items[1]?.id).toBe('c1');

    const byMulti = filterSyncedParties(PARTIES, 'umair 1046');

    expect(byMulti.items.map((p) => p.id)).toEqual(['c1']);

    const byPhone = filterSyncedParties(PARTIES, '0333123');

    expect(byPhone.items.map((p) => p.id)).toEqual(['c3']);
  });

  it('filters synced products by stock, service posSellable, categoryIds, familyName, pagination, and barcode ranking', () => {
    const prods: SearchProductHit[] = [
      { id: 'p1', code: 'BAT-12', sku: null, barcode: '999', name: 'Solar Battery 12V', productType: 'stock', categoryId: 'cat-a', familyName: 'Deep Cycle', defaultBusinessUnitId: null, salePrice: 100, purchaseCost: 80, lowStockThreshold: 1, stockOnHand: 0, lots: [], status: 'active' },
      { id: 'p2', code: 'SRV-1', sku: null, barcode: null, name: 'Battery Checkup', productType: 'service', categoryId: 'cat-b', familyName: null, defaultBusinessUnitId: null, salePrice: 50, purchaseCost: 0, lowStockThreshold: 0, stockOnHand: 0, lots: [], status: 'active' },
      { id: 'p3', code: 'BAT-24', sku: null, barcode: '888', name: 'Solar Battery 24V', productType: 'stock', categoryId: 'cat-a', familyName: 'Tubular Series', defaultBusinessUnitId: null, salePrice: 200, purchaseCost: 150, lowStockThreshold: 1, stockOnHand: 5, lots: [], status: 'active' },
    ];

    expect(filterSyncedProducts(prods, 'battery', { inStock: true }).items.map((p) => p.id)).toEqual(['p3']);
    expect(filterSyncedProducts(prods, 'battery', { posSellable: true }).items.map((p) => p.id)).toEqual(['p2', 'p3']);
    expect(filterSyncedProducts(prods, '', { inStockFirst: true }).items.map((p) => p.id)).toEqual(['p3', 'p2', 'p1']);
    expect(filterSyncedProducts(prods, 'battery', { inStockFirst: true }).items.map((p) => p.id)).toEqual(['p2', 'p3', 'p1']);
    expect(filterSyncedProducts(prods, '999', { inStockFirst: true }).items.map((p) => p.id)).toEqual(['p1']);
    expect(filterSyncedProducts(prods, '', { posSellable: true, categoryIds: ['cat-a'] }).items.map((p) => p.id)).toEqual(['p3']);
    expect(filterSyncedProducts(prods, 'tubular').items.map((p) => p.id)).toEqual(['p3']);
    expect(filterSyncedProducts(prods, '888').items[0]?.id).toBe('p3');

    const paged = paginateSyncedProducts(prods, '', { posSellable: true }, 1, 5);

    expect(paged.total).toBe(2);
    expect(paged.activePage).toBe(1);
    expect(paged.items.map((p) => p.id)).toEqual(['p2']);
  });
});
