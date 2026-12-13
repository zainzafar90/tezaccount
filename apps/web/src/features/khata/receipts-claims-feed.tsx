import { Sparkles } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Badge } from '../../components/ui/badge';
import { Container, ContainerHeader } from '../../components/ui/container';
import { claimResolutionKey } from './claim-resolution-key';
import type { CustomerClaimSummary, ReceiptView } from './khata.types';

export interface ReceiptsClaimsFeedProps {
  receipts: ReceiptView[];
  claims: CustomerClaimSummary[];
}

const ALLOC_KEYS: Record<string, ParseKeys<'ledger'>> = {
  pro_rata: 'allocation.pro_rata',
  priority_waterfall: 'allocation.priority_waterfall',
  manual: 'allocation.manual',
};

const EMPTY = 'px-4 py-6 text-sm text-ui-fg-muted sm:px-6';
const ROW = 'space-y-2 px-4 py-3 text-sm sm:px-6';

function ReceiptRow({ receipt }: { receipt: ReceiptView }) {
  const { t } = useTranslation('ledger');
  const { currencyPrefix } = useLocale();

  return (
    <li className={ROW}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono-num font-medium text-ui-fg-base">{receipt.voucherNo}</span>
        <span className="font-mono-num font-medium text-emerald-700 dark:text-emerald-400">
          +{formatDisplayCurrency(receipt.totalSettled, currencyPrefix)}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge color="zinc">{t(ALLOC_KEYS[receipt.allocationMode] ?? 'allocation.manual')}</Badge>
        {receipt.allocations.map((alloc) => (
          <span key={`${receipt.id}-${alloc.invoiceId}-${alloc.businessUnitId}`} className="font-mono-num text-xs text-ui-fg-subtle">
            {alloc.businessUnitName}: {alloc.allocated.toLocaleString()}
          </span>
        ))}
      </div>
    </li>
  );
}

function ClaimRow({ claim }: { claim: CustomerClaimSummary }) {
  const { t } = useTranslation('ledger');
  const { currencyPrefix } = useLocale();

  return (
    <li className={ROW}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="font-mono-num font-medium text-ui-fg-base">{claim.claimNumber}</span>
          <Badge color="zinc">{t(claimResolutionKey(claim.resolution))}</Badge>
        </span>
        <span className="font-mono-num shrink-0 font-medium text-ui-fg-base">
          {claim.approvedAmount > 0 ? formatDisplayCurrency(claim.approvedAmount, currencyPrefix) : '—'}
        </span>
      </div>
      <p className="text-ui-fg-subtle">
        {claim.productName} ({claim.businessUnitName}) — {claim.reason}
      </p>
      {claim.interUnitClearings.length > 0 && (
        <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          <Sparkles className="size-3.5 shrink-0" />
          {t('receipts.autoClearing', {
            items: claim.interUnitClearings
              .map((item) => `${item.fromUnitName} → ${item.toUnitName} ${formatDisplayCurrency(item.amount, currencyPrefix)}`)
              .join(' · '),
          })}
        </p>
      )}
    </li>
  );
}

export function ReceiptsClaimsFeed({ receipts, claims }: ReceiptsClaimsFeedProps) {
  const { t } = useTranslation('ledger');

  return (
    <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
      <Container>
        <ContainerHeader title={`${t('trancheReceiptsTitle')} (${receipts.length})`} />
        {receipts.length === 0 ? (
          <p className={EMPTY}>{t('receipts.empty')}</p>
        ) : (
          <ul className="divide-y divide-ui-border-base">
            {receipts.map((receipt) => <ReceiptRow key={receipt.id} receipt={receipt} />)}
          </ul>
        )}
      </Container>

      <Container>
        <ContainerHeader title={`${t('claimsClearingTitle')} (${claims.length})`} />
        {claims.length === 0 ? (
          <p className={EMPTY}>
            <Trans t={t} i18nKey="receipts.noClaims" values={{ action: t('logClaim') }} components={{ bold: <strong className="font-medium text-ui-fg-base" /> }} />
          </p>
        ) : (
          <ul className="divide-y divide-ui-border-base">
            {claims.map((claim) => <ClaimRow key={claim.id} claim={claim} />)}
          </ul>
        )}
      </Container>
    </div>
  );
}
