import { forwardRef, useEffect, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { todayPktIsoDate } from '../../app/format-date';
import { useLocale } from '../../app/locale-context';
import type { UrlPagedList } from '../../app/use-url-paged-list';
import { Badge, StatusDot, type BadgeColor } from '../../components/ui/badge';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { DateText } from '../../components/ui/date-text';
import { Input } from '../../components/ui/input';
import { ListSearchInput } from '../../components/ui/list-search-input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { stockLotLabel } from '../sales/stock-lot-label';
import { RmaSettleActions } from './quarantine-stock-table';
import type { SettleRmaPayload, ShelfWarrantyClaimItem } from './shelf-warranty.api';

export interface SupplierRmaQueueProps {
  claims: ShelfWarrantyClaimItem[];
  total: number;
  approvedTotal: number;
  list: UrlPagedList;
  today?: string;
  isSettling: boolean;
  onSettleRma: (payload: SettleRmaPayload) => void;
}

interface SupplierRmaClaimRowProps {
  claim: ShelfWarrantyClaimItem;
  today?: string;
  highlighted: boolean;
  isSettling: boolean;
  onSettleRma: (payload: SettleRmaPayload) => void;
}

const RMA_STATUS: Record<string, { key: ParseKeys<'warranty'>; color: BadgeColor }> = {
  open_with_supplier: { key: 'rma.status.openWithSupplier', color: 'amber' },
  unrecoverable: { key: 'rma.status.unrecoverable', color: 'rose' },
  supplier_replacement: { key: 'rma.status.supplierReplacement', color: 'emerald' },
  supplier_credit: { key: 'rma.status.supplierCredit', color: 'emerald' },
  written_off: { key: 'rma.status.writtenOff', color: 'zinc' },
  not_required: { key: 'rma.status.notRequired', color: 'zinc' },
  needs_review: { key: 'rma.status.needsReview', color: 'amber' },
  customer_logged: { key: 'rma.status.customerLogged', color: 'sky' },
};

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

const SupplierRmaClaimRow = forwardRef<HTMLDivElement, SupplierRmaClaimRowProps>(function SupplierRmaClaimRow(
  { claim, today, highlighted, isSettling, onSettleRma },
  ref
) {
  const { t } = useTranslation(['warranty', 'common']);
  const [notes, setNotes] = useState('');
  const status = RMA_STATUS[claim.supplierRmaStatus];
  const isOpen = claim.supplierRmaStatus === 'open_with_supplier';
  const isClosed = !isOpen && !['needs_review', 'customer_logged'].includes(claim.supplierRmaStatus);

  return (
    <div
      ref={ref}
      role="group"
      aria-label={claim.claimNumber}
      aria-current={highlighted || undefined}
      className={cn(
        'flex scroll-mt-24 flex-wrap items-center justify-between gap-4 px-4 py-4 text-sm sm:px-6',
        highlighted && 'bg-ui-bg-highlight shadow-[inset_3px_0_0_0_var(--color-emerald-600)]'
      )}
    >
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-mono-num font-medium text-ui-fg-base">{claim.claimNumber}</span>
          <StatusDot color={status?.color ?? 'zinc'}>{status ? t(status.key) : claim.supplierRmaStatus.replace(/_/g, ' ')}</StatusDot>
          {!claim.supplierName && <Badge color="rose">{t('rma.unassignedSupplier')}</Badge>}
        </div>
        <p className="text-ui-fg-base">
          {claim.productName} ({claim.businessUnitName}) · {t('lots.units', { count: claim.qty })}
          {claim.supplierName && <span className="text-ui-fg-subtle"> · {claim.supplierName}</span>}
        </p>
        <p className="text-ui-fg-subtle">
          <DateText value={claim.claimDate} />
          {claim.customerName && <> · {t('rma.customerMeta', { customer: claim.customerName })}</>}
          {claim.sourceInvoiceNumber && <> · {t('rma.invoiceMeta', { invoice: claim.sourceInvoiceNumber })}</>}
          {claim.eligibilitySummary && <> · {claim.eligibilitySummary}</>}
        </p>
        {(claim.lotCode || claim.serialNumber) && (
          <p className="break-words text-ui-fg-subtle">
            {t('rma.original', { lot: stockLotLabel({ lotCode: claim.lotCode ?? '', serialNumber: claim.serialNumber }) })}
          </p>
        )}
        {claim.replacementLots?.map(lot => (
          <p key={lot.lotId} className="break-words font-medium text-emerald-700 dark:text-emerald-400">
            {t('rma.issued', { lot: stockLotLabel(lot), qty: lot.qty })}
          </p>
        ))}
        {claim.notes && claim.notes !== claim.reason && <p className="text-ui-fg-subtle">{claim.notes}</p>}
      </div>

      {isOpen && (
        <RmaSettleActions
          serialNumber={claim.serialNumber} supplierId={claim.supplierId} isSettling={isSettling}
          onSettle={(outcome, picked) => onSettleRma({
            claimId: claim.id,
            settledDate: today ?? todayPktIsoDate(),
            supplierId: picked.supplierId,
            notes: notes.trim() || undefined,
            outcome,
            replacementSerial: picked.replacementSerial,
          })}
        >
          <div className="w-full sm:w-48">
            <Input aria-label={t('common:fields.notes')} placeholder={t('common:fields.notes')} value={notes} maxLength={500}
              onChange={(event) => setNotes(event.target.value)} />
          </div>
        </RmaSettleActions>
      )}
      {isClosed && (
        <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="size-4" /> {t('rma.closed')}
        </span>
      )}
    </div>
  );
});

export function SupplierRmaQueue({ claims, total, approvedTotal, list, today, isSettling, onSettleRma }: SupplierRmaQueueProps) {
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
          key={claim.id} ref={claim.id === matchId ? matchRef : undefined} claim={claim} today={today}
          highlighted={claim.id === matchId} isSettling={isSettling} onSettleRma={onSettleRma}
        />
      ))}
      <PaginationBar flush page={list.page} pageSize={list.pageSize} total={total} onPageChange={list.setPage} />
    </Container>
  );
}
