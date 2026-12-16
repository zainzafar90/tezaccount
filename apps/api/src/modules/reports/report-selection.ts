import { and, inArray, type SQLWrapper } from 'drizzle-orm';
import { products, type TezAccountTx } from '@tezaccount/db';
import { resolveCategorySubtreeIdsTx } from '../masters/category-tree.helper.js';
import type { ReportRunRequest } from './report-types.js';

export function selectedValues<T extends string>(single?: T, multiple?: T[]) {
  return multiple ?? (single ? [single] : undefined);
}

export function matchesSelection(column: SQLWrapper, single?: string, multiple?: string[]) {
  const selected = selectedValues(single, multiple);

  return selected ? inArray(column, selected) : undefined;
}

export async function reportCategoryIdsTx(tx: TezAccountTx, req: ReportRunRequest) {
  const roots = selectedValues(req.categoryId, req.categoryIds);

  return roots && resolveCategorySubtreeIdsTx(tx, req.organizationId, roots);
}

export async function reportProductFilterTx(tx: TezAccountTx, req: ReportRunRequest) {
  const ids = await reportCategoryIdsTx(tx, req);

  return and(
    matchesSelection(products.id, req.productId, req.productIds),
    matchesSelection(products.familyId, req.familyId, req.familyIds),
    ids ? inArray(products.categoryId, ids) : undefined
  );
}
