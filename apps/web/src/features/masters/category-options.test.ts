import { describe, expect, it } from 'vitest';
import { categorySubtreeHeight, isValidCategoryParent } from './category-options';
import type { CategoryMasterDto } from './masters.types';

function cat(id: string, name: string, parentId: string | null, depth: number, path: string, status = 'active'): CategoryMasterDto {
  return { id, name, parentId, depth, path, status, productCount: 0, subtreeProductCount: 0, hasChildren: false };
}

describe('category-options reparent guards', () => {
  it('computes subtree height and blocks self, descendants, archived parents, and max-depth overflow', () => {
    const root = cat('c-root', 'Glass Protector', null, 0, '/c-root/');
    const child = cat('c-child', 'Lets ME', 'c-root', 1, '/c-root/c-child/');
    const grand = cat('c-grand', 'OG Glass', 'c-child', 2, '/c-root/c-child/c-grand/');
    const other = cat('c-other', 'Accessories', null, 0, '/c-other/');
    const archived = cat('c-arch', 'Old Cat', null, 0, '/c-arch/', 'inactive');
    const deep = cat('c-deep', 'Level 7', null, 7, '/c-deep/');
    const all = [root, child, grand, other, archived, deep];

    expect(categorySubtreeHeight(root, all)).toBe(2);
    expect(categorySubtreeHeight(child, all)).toBe(1);
    expect(categorySubtreeHeight(grand, all)).toBe(0);

    expect(isValidCategoryParent(other, child, 1)).toBe(true);
    expect(isValidCategoryParent(child, child, 1)).toBe(false);
    expect(isValidCategoryParent(grand, child, 1)).toBe(false);
    expect(isValidCategoryParent(archived, child, 1)).toBe(false);
    expect(isValidCategoryParent(deep, child, 1)).toBe(false);
  });
});
