import type { ShelfWarrantyClaimItem } from './shelf-warranty.types';

export function claimSearchMatch(claims: ShelfWarrantyClaimItem[], query: string | undefined): ShelfWarrantyClaimItem | undefined {
  const needle = query?.trim().toLowerCase();

  if (!needle) {
    return undefined;
  }

  const exact = claims.filter((claim) => claim.claimNumber.toLowerCase() === needle);

  if (exact.length === 1) {
    return exact[0];
  }

  return claims.length === 1 ? claims[0] : undefined;
}
