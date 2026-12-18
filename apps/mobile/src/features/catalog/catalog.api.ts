import { z } from 'zod';
import { requestJson } from '../../core/http-client';
import { readJsonFile, writeJsonFile } from '../../core/json-file-store';
import { mergeCatalogDelta } from './catalog-search';
import { catalogSnapshotSchema, type CatalogSnapshot, type ProductSearchHit } from './catalog.types';

const CATALOG_VERSION = 2;
const PAGE_SIZE = 500;
const MAX_PAGES = 20;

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
const syncPageSchema = z.object({
  serverTime: z.string().min(1),
  full: z.boolean(),
  hasMore: z.boolean(),
  nextCursorId: z.string().nullable(),
  items: z.array(productHitSchema),
});

function catalogFile(organizationId: string): string {
  return `catalog-${organizationId}.json`;
}

export function readCachedCatalog(organizationId: string): CatalogSnapshot | undefined {
  const stored = readJsonFile(catalogFile(organizationId), catalogSnapshotSchema);

  return stored.status === 'ok' ? stored.value : undefined;
}

async function pullSyncPages(since?: string) {
  const hits: ProductSearchHit[] = [];
  let cursorId: string | null = null;
  let serverTime = since ?? new Date().toISOString();
  let full = !since;
  let capped = false;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const query = new URLSearchParams({ type: 'products', limit: String(PAGE_SIZE) });

    if (since) {
      query.set('updatedAfter', since);
    }

    if (cursorId) {
      query.set('cursorId', cursorId);
    }

    const res = await requestJson(`/api/masters/sync?${query.toString()}`, syncPageSchema);

    if (page === 0) {
      serverTime = res.serverTime;
      full = res.full;
    }

    hits.push(...res.items);

    if (!res.hasMore || !res.nextCursorId) {
      break;
    }

    cursorId = res.nextCursorId;
    capped = page === MAX_PAGES - 1;
  }

  return { hits, serverTime, full, capped };
}

export async function fetchCatalog(organizationId: string): Promise<CatalogSnapshot> {
  const startedAt = Date.now();
  const cached = readCachedCatalog(organizationId);
  const cursor = cached?.version === CATALOG_VERSION ? cached.cursor : undefined;
  let pulled = await pullSyncPages(cursor);

  /* Truncated delta falls back to active snapshot */
  if (pulled.capped && cursor) {
    pulled = await pullSyncPages(undefined);
  }

  const products = mergeCatalogDelta(cached?.products ?? [], pulled.hits, pulled.full);
  const snapshot: CatalogSnapshot = {
    version: CATALOG_VERSION,
    savedAt: startedAt,
    ...(pulled.capped ? {} : { cursor: pulled.serverTime }),
    products,
  };

  writeJsonFile(catalogFile(organizationId), snapshot);

  return snapshot;
}
