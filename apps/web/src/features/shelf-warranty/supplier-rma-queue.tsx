import { useEffect, useRef } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import type { UrlPagedList } from '../../app/use-url-paged-list';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { ListSearchInput } from '../../components/ui/list-search-input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { SupplierRmaClaimRow } from './supplier-rma-claim-row';
import type { SettleRmaPayload } from './shelf-warranty.api';
import type { ShelfWarrantyClaimItem } from './shelf-warranty.types';

export interface SupplierRmaQueueProps {
  claims: ShelfWarrantyClaimItem[];
  total: number;
  approvedTotal: number;
  list: UrlPagedList;
  today?: string;
  isSettling: boolean;
  onSettleRma: (payload: SettleRmaPayload) => void;
}

export function SupplierRmaQueue({
  claims,
  total,
  approvedTotal,
  list,
  today,
  isSettling,
  onSettleRma,
}: SupplierRmaQueueProps) {
  const { t } = useTranslation(['warranty', 'ui']);
  const { currencyPrefix } = useLocale();
  const matchRef = useRef<HTMLDivElement>(null);
  const deepLinkQuery = useRef(list.params.q);
  const matchId = claimSearchMatch(claims, list.params.q)?.id;
  const isDeepLink = Boolean(matchId) && list.params.q === deepLinkQuery.current;

  useEffect(() => {
    if (isDeepLink) {
      matchRef.current?.scrollIntoView({ block: 'center' });
    }
  }, [isDeepLink, matchId]);

  return (
    <Container>
      <ContainerHeader
        title={t('rma.heading', { count: total })}
        subtitle={<span className="font-mono-num">{t('ui:list.filteredTotal')}: {formatDisplayCurrency(approvedTotal, currencyPrefix)}</span>}
      />
      <ContainerSection>
        <ListSearchInput value={list.search} onChange={list.setSearch} />
      </ContainerSection>
      {claims.length === 0 && (
        <p className="px-4 py-6 text-sm text-ui-fg-subtle sm:px-6">
          <Trans t={t} i18nKey="rma.empty" components={{ b: <strong className="font-medium text-ui-fg-base" /> }} />
        </p>
      )}
      {claims.map((claim) => (
        <SupplierRmaClaimRow
          key={claim.id}
          ref={claim.id === matchId ? matchRef : undefined}
          claim={claim}
          today={today}
          highlighted={claim.id === matchId}
          isSettling={isSettling}
          onSettleRma={onSettleRma}
        />
      ))}
      <PaginationBar flush page={list.page} pageSize={list.pageSize} total={total} onPageChange={list.setPage} />
    </Container>
  );
}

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
