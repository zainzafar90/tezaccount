import { describe, expect, it } from 'vitest';
import { claimSearchMatch } from './supplier-rma-queue';
import type { ShelfWarrantyClaimItem } from './shelf-warranty.types';

const claim = (id: string, claimNumber: string) => ({ id, claimNumber }) as ShelfWarrantyClaimItem;

describe('claimSearchMatch', () => {
  it('highlights nothing without a search', () => {
    expect(claimSearchMatch([claim('a', 'CLM-1')], '  ')).toBeUndefined();
  });

  it('picks the exact claim number case-insensitively among several results', () => {
    expect(claimSearchMatch([claim('a', 'CLM-10'), claim('b', 'CLM-1')], 'clm-1')?.id).toBe('b');
  });

  it('picks the only filtered result', () => {
    expect(claimSearchMatch([claim('a', 'CLM-10')], 'panel')?.id).toBe('a');
  });

  it('highlights nothing when several partial matches remain', () => {
    expect(claimSearchMatch([claim('a', 'CLM-10'), claim('b', 'CLM-11')], 'clm-1')).toBeUndefined();
  });
});
