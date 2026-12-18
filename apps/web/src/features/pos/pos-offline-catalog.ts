import type { QueryClient } from '@tanstack/react-query';
import { getActiveBranchId } from '../../app/active-branch';
import type { MastersSearchResponse, SearchProductHit } from '../masters/masters-search.api';

import { isPosOutOfStock } from './pos-stock';

export interface CategoryTreeNode {
  id: string;
  parentId?: string | null;
}

export interface PaginatedCachedProducts {
  items: SearchProductHit[];
  total: number;
}

export function cachedPosProductLists(qc: QueryClient, branchId: string | null = getActiveBranchId()): SearchProductHit[][] {
  return qc
    .getQueryCache()
    .findAll({ queryKey: ['masters-search', 'products', branchId ?? ''] })
    .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)
    .map((query) => (query.state.data as MastersSearchResponse<SearchProductHit> | undefined)?.items ?? []);
}

export function isPosActiveProduct(p: SearchProductHit): boolean {
  return p.status === 'active';
}

export function isPosSellableProduct(p: SearchProductHit): boolean {
  return p.status === 'active' && !isPosOutOfStock(p);
}

export function isExactProductCode(p: SearchProductHit, needle: string): boolean {
  return p.code.toLowerCase() === needle || (p.sku ?? '').toLowerCase() === needle || (p.barcode ?? '').toLowerCase() === needle;
}

export function expandCategorySubtree(selectedIds: readonly string[], categories: readonly CategoryTreeNode[]): string[] {
  if (selectedIds.length === 0) {
    return [];
  }

  const childrenByParent = new Map<string, string[]>();

  for (const cat of categories) {
    if (!cat.parentId) {
      continue;
    }

    const list = childrenByParent.get(cat.parentId) ?? [];

    list.push(cat.id);
    childrenByParent.set(cat.parentId, list);
  }

  const expanded = new Set<string>(selectedIds);
  const queue = [...expanded];

  for (let current = queue.shift(); current !== undefined; current = queue.shift()) {
    for (const childId of childrenByParent.get(current) ?? []) {
      if (!expanded.has(childId)) {
        expanded.add(childId);
        queue.push(childId);
      }
    }
  }

  return [...expanded];
}

export function collectEligibleCached(lists: SearchProductHit[][] | undefined, categoryIds: string[]): SearchProductHit[] {
  if (!lists || lists.length === 0) {
    return [];
  }

  const allowed = categoryIds.length > 0 ? new Set(categoryIds) : null;
  const seen = new Set<string>();
  const out: SearchProductHit[] = [];

  for (const prod of lists.flat()) {
    const isAllowed = !allowed || (Boolean(prod.categoryId) && allowed.has(prod.categoryId ?? ''));

    if (!seen.has(prod.id) && isPosActiveProduct(prod) && isAllowed) {
      out.push(prod);
    }

    seen.add(prod.id);
  }

  out.sort((a, b) => Number(isPosOutOfStock(a)) - Number(isPosOutOfStock(b)));

  return out;
}

export function paginateCachedProducts(
  lists: SearchProductHit[][], term: string, limit: number, offset = 0, categoryIds: string[] = []
): PaginatedCachedProducts {
  const needle = term.trim().toLowerCase();
  const eligible = collectEligibleCached(lists, categoryIds);
  const start = Math.max(0, offset);

  if (!needle) {
    return { items: eligible.slice(start, start + limit), total: eligible.length };
  }

  const exact: SearchProductHit[] = [];
  const partial: SearchProductHit[] = [];

  for (const prod of eligible) {
    const haystack = `${prod.name} ${prod.code} ${prod.sku ?? ''} ${prod.barcode ?? ''}`.toLowerCase();

    if (isExactProductCode(prod, needle)) {
      exact.push(prod);
    } else if (haystack.includes(needle)) {
      partial.push(prod);
    }
  }

  const matched = [...exact, ...partial];

  return { items: matched.slice(start, start + limit), total: matched.length };
}

export function paginateCachedCatalogPage(
  lists: SearchProductHit[][], term: string, pageSize: number, page: number, categoryIds: string[] = []
): PaginatedCachedProducts & { activePage: number } {
  const all = paginateCachedProducts(lists, term, Number.MAX_SAFE_INTEGER, 0, categoryIds);
  const maxPage = Math.max(0, Math.ceil(all.total / pageSize) - 1);
  const activePage = Math.min(Math.max(0, page), maxPage);
  const start = activePage * pageSize;

  return { items: all.items.slice(start, start + pageSize), total: all.total, activePage };
}

export function searchCachedProducts(lists: SearchProductHit[][], term: string, limit: number, categoryIds: string[] = []): SearchProductHit[] {
  return paginateCachedProducts(lists, term, limit, 0, categoryIds).items;
}
