import { CLAIM_STATUSES, type ClaimStatus } from '@tezaccount/shared';
import { DomainError } from '../../infra/errors.js';

export const CLAIM_LIST_FILTERS = ['open', 'settled', 'all'] as const;

export type ClaimListFilter = (typeof CLAIM_LIST_FILTERS)[number];
export type ClaimListBucket = 'open' | 'settled' | 'rejected';

const BUCKET_BY_STATUS: Record<ClaimStatus, ClaimListBucket> = {
  logged: 'open',
  inspected: 'open',
  approved: 'open',
  settled: 'settled',
  rejected: 'rejected',
};

function isClaimStatus(value: string): value is ClaimStatus {
  return (CLAIM_STATUSES as readonly string[]).includes(value);
}

export function claimListBucket(status: string): ClaimListBucket {
  if (!isClaimStatus(status)) {
    throw new DomainError(`Unknown claim status: ${status}`, 500, 'CLAIM_STATUS_UNKNOWN');
  }

  return BUCKET_BY_STATUS[status];
}

export function claimStatusesInBucket(bucket: ClaimListBucket): ClaimStatus[] {
  return CLAIM_STATUSES.filter((status) => BUCKET_BY_STATUS[status] === bucket);
}
