import { z } from 'zod';
import type { CatalogProduct } from '../catalog/catalog.types';

export const MAX_LINE_QTY = 9_999;

export const cartLineSchema = z.object({
  productId: z.string().min(1),
  name: z.string(),
  unitPriceMinor: z.string().regex(/^\d+$/),
  itemDiscountBps: z.number().int().min(0).max(10_000),
  qty: z.number().int().min(1).max(MAX_LINE_QTY),
});

export type CartLine = z.infer<typeof cartLineSchema>;

export type CartAction =
  | { type: 'add'; product: CatalogProduct }
  | { type: 'step'; productId: string; delta: 1 | -1 }
  | { type: 'replace'; lines: CartLine[] }
  | { type: 'clear' };

function addProduct(lines: readonly CartLine[], product: CatalogProduct): CartLine[] {
  const existing = lines.find((line) => line.productId === product.id);

  if (!existing) {
    return [
      ...lines,
      { productId: product.id, name: product.name, unitPriceMinor: product.priceMinor, itemDiscountBps: product.itemDiscountBps, qty: 1 },
    ];
  }

  return lines.map((line) => (line === existing ? { ...line, qty: Math.min(line.qty + 1, MAX_LINE_QTY) } : line));
}

function stepLine(lines: readonly CartLine[], productId: string, delta: 1 | -1): CartLine[] {
  return lines
    .map((line) => (line.productId === productId ? { ...line, qty: Math.min(line.qty + delta, MAX_LINE_QTY) } : line))
    .filter((line) => line.qty > 0);
}

export function cartReducer(lines: CartLine[], action: CartAction): CartLine[] {
  switch (action.type) {
    case 'add':
      return addProduct(lines, action.product);
    case 'step':
      return stepLine(lines, action.productId, action.delta);
    case 'replace':
      return action.lines;
    case 'clear':
      return [];
  }
}

export function cartItemCount(lines: readonly CartLine[]): number {
  return lines.reduce((sum, line) => sum + line.qty, 0);
}

export function cartSummary(lines: readonly CartLine[]): string {
  return lines.map((line) => `${line.name} ×${line.qty}`).join(', ');
}
