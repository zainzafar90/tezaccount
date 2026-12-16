import { z } from 'zod';
import { requestJson } from '../../core/http-client';
import { readJsonFile, writeJsonFile } from '../../core/json-file-store';
import { isSellable, toCatalogProduct } from './catalog-search';
import { catalogSnapshotSchema, type CatalogSnapshot, type ProductSearchHit } from './catalog.types';

const PAGE_SIZE = 100;
const MAX_PRODUCTS = 5_000;

const productHitSchema = z.object({
  id: z.string(),
  code: z.string(),
  sku: z.string().nullable(),
  barcode: z.string().nullable().optional(),
  name: z.string(),
  productType: z.string(),
  salePrice: z.number(),
  salePriceMinor: z.string().optional(),
  itemDiscountBps: z.number().optional(),
  stockOnHand: z.number(),
  status: z.string(),
  familyId: z.string().nullable().optional(),
  familyName: z.string().nullable().optional(),
  optionValues: z.record(z.string(), z.string()).nullable().optional(),
});
const searchPageSchema = z.object({ total: z.number(), items: z.array(productHitSchema) });

function catalogFile(organizationId: string): string {
  return `catalog-${organizationId}.json`;
}

export function readCachedCatalog(organizationId: string): CatalogSnapshot | undefined {
  const stored = readJsonFile(catalogFile(organizationId), catalogSnapshotSchema);

  return stored.status === 'ok' ? stored.value : undefined;
}

export async function fetchCatalog(organizationId: string): Promise<CatalogSnapshot> {
  const hits: ProductSearchHit[] = [];

  for (let offset = 0; offset < MAX_PRODUCTS; offset += PAGE_SIZE) {
    const query = new URLSearchParams({ type: 'products', q: '', limit: String(PAGE_SIZE), offset: String(offset), posSellable: '1' });
    const page = await requestJson(`/api/masters/search?${query.toString()}`, searchPageSchema);

    hits.push(...page.items);

    if (page.items.length < PAGE_SIZE || hits.length >= page.total) {
      break;
    }
  }

  const snapshot: CatalogSnapshot = { savedAt: Date.now(), products: hits.filter(isSellable).map(toCatalogProduct) };

  writeJsonFile(catalogFile(organizationId), snapshot);

  return snapshot;
}
