import { buildOrderedCategoryTree, isCategoryDescendant, MAX_CATEGORY_DEPTH } from '@tezaccount/shared';
import type { CategoryMasterDto } from './masters.types';

export function orderedCategoriesOf(categories: readonly CategoryMasterDto[]) {
  return buildOrderedCategoryTree(categories);
}

export function categoryOptionLabel(cat: Pick<CategoryMasterDto, 'name' | 'fullPathName'>): string {
  return cat.fullPathName || cat.name;
}

export function categorySubtreeHeight(cat: CategoryMasterDto, all: readonly CategoryMasterDto[]): number {
  const baseDepth = cat.depth ?? 0;
  let maxDepth = baseDepth;

  for (const other of all) {
    if (other.id !== cat.id && isCategoryDescendant(other, cat)) {
      const d = other.depth ?? 0;

      if (d > maxDepth) {
        maxDepth = d;
      }
    }
  }

  return Math.max(0, maxDepth - baseDepth);
}

export function isValidCategoryParent(
  candidate: CategoryMasterDto,
  node: CategoryMasterDto,
  subtreeHeight: number
): boolean {
  if (candidate.status !== 'active' || isCategoryDescendant(candidate, node)) {
    return false;
  }

  return (candidate.depth ?? 0) + 1 + subtreeHeight <= MAX_CATEGORY_DEPTH;
}
