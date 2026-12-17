import { and, inArray, type SQLWrapper } from 'drizzle-orm';
import { products, type TezAccountTx } from '@tezaccount/db';
import { resolveCategorySubtreeIdsTx } from '../masters/category-tree.helper.js';
import type { ReportRunRequest } from './report-types.js';

export function selectedValues<T extends string>(single?: T, multiple?: T[]) {
  if (multiple && multiple.length > 0) {
    return multiple;
  }

  return single ? [single] : undefined;
}

export function selectedPartyIds(req: Pick<ReportRunRequest, 'partyId' | 'partyIds'>, roleIds?: string[]) {
  const combined = [...(roleIds ?? []), ...(req.partyIds ?? []), ...(req.partyId ? [req.partyId] : [])];

  return combined.length > 0 ? [...new Set(combined)] : undefined;
}

export function matchesSelection(column: SQLWrapper, single?: string, multiple?: string[]) {
  const selected = selectedValues(single, multiple);

  return selected ? inArray(column, selected) : undefined;
}

export function matchesPartySelection(column: SQLWrapper, req: Pick<ReportRunRequest, 'partyId' | 'partyIds'>, roleIds?: string[]) {
  const selected = selectedPartyIds(req, roleIds);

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
