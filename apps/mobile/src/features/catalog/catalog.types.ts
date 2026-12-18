import { z } from 'zod';

export const catalogProductSchema = z.object({
  id: z.string().min(1),
  code: z.string(),
  sku: z.string().nullable(),
  barcode: z.string().nullable(),
  name: z.string(),
  priceMinor: z.string().regex(/^\d+$/),
  itemDiscountBps: z.number().int().min(0).max(10_000),
  stockOnHand: z.number(),
  isService: z.boolean(),
  familyId: z.string().nullable().optional(),
  familyName: z.string().nullable().optional(),
  optionValues: z.record(z.string(), z.string()).nullable().optional(),
});

export type CatalogProduct = z.infer<typeof catalogProductSchema>;

export const catalogSnapshotSchema = z.object({
  version: z.number().int().optional(),
  savedAt: z.number(),
  cursor: z.string().optional(),
  products: z.array(catalogProductSchema),
});

export type CatalogSnapshot = z.infer<typeof catalogSnapshotSchema>;

export interface ProductSearchHit {
  id: string;
  code: string;
  sku: string | null;
  barcode?: string | null;
  name: string;
  productType: string;
  salePrice: number;
  salePriceMinor?: string;
  itemDiscountBps?: number;
  stockOnHand: number;
  status: string;
  familyId?: string | null;
  familyName?: string | null;
  optionValues?: Record<string, string> | null;
}
