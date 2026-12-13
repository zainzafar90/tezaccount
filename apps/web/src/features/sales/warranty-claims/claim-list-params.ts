import { useUrlPagedList } from '../../../app/use-url-paged-list';
import { useUrlParam } from '../../../app/url-state';
import { parseClaimListFilter, type ClaimListFilter } from './claims-list.api';

export const CLAIM_PAGE_SIZE = 25;

export function useClaimListParams() {
  const list = useUrlPagedList('c', CLAIM_PAGE_SIZE);
  const [rawStatus, setRawStatus] = useUrlParam('cstatus', 'all');
  const [highlightId, setHighlightId] = useUrlParam('highlight', '');
  const status = parseClaimListFilter(rawStatus);

  function setStatus(next: ClaimListFilter) {
    setRawStatus(next);
    list.setPage(0);
  }

  function focusClaim(claimId: string) {
    list.setSearch('');
    setRawStatus('all');
    setHighlightId(claimId);
  }

  return {
    ...list, status, setStatus, highlightId, setHighlightId, focusClaim,
    params: { ...list.params, status },
  };
}
