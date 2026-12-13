import { useEffect, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { minorToNumber } from '@tezaccount/shared';
import { formatDisplayCurrency } from '../../app/format-currency';
import { Table, TableActionsHeaderCell, TableBody, TableHead, TableHeaderCell } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { SearchProductHit } from '../masters/masters-search.api';
import type { PosCartLine } from './pos-cart-panel';
import type { PosCatalogKeyboardHandle } from './pos-keyboard-utils';
import { rapidSubtotalMinor, type RapidEntryIssue } from './pos-rapid-entry-rules';
import { PosRapidEntryRow } from './pos-rapid-entry-row';
import { PosRapidSearchRow } from './pos-rapid-search-row';
import { usePosRapidEntry } from './use-pos-rapid-entry';

export interface PosRapidEntryPanelProps {
  lines: PosCartLine[];
  currencyPrefix: string;
  canOverridePrice: boolean;
  isLocked: boolean;
  isOffline: boolean;
  saleEpoch: number;
  searchInputRef: RefObject<HTMLInputElement | null>;
  catalogNavRef?: RefObject<PosCatalogKeyboardHandle | null>;
  onAdd: (prod: SearchProductHit, qty: number, saleEpoch: number) => void;
  onSetQty: (productId: string, qty: number) => void;
  onSetRate: (productId: string, rateOverrideMinor: string | undefined) => void;
  onRemove: (productId: string) => void;
  onAdjustLastQty: (delta: number) => void;
}

function useIssueMessage(issue: RapidEntryIssue | null): string | null {
  const { t } = useTranslation('pos');

  if (!issue) {
    return null;
  }

  if (issue.kind === 'search') {
    return t('rapid.issue.search');
  }

  return issue.kind === 'qty' ? t('rapid.issue.qty') : t('rapid.issue.rate');
}

export function PosRapidEntryPanel(props: PosRapidEntryPanelProps) {
  const { lines, currencyPrefix, canOverridePrice, isLocked, searchInputRef } = props;
  const { t } = useTranslation('pos');
  const entry = usePosRapidEntry(props);
  const issueMessage = useIssueMessage(entry.shownIssue);
  const subtotal = formatDisplayCurrency(minorToNumber(rapidSubtotalMinor(lines)), currencyPrefix);

  useEffect(() => {
    searchInputRef.current?.focus();
  }, [searchInputRef]);

  return (
    <section
      data-pos-rapid-entry="true"
      aria-label={t('rapid.heading')}
      className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg bg-ui-bg-base shadow-elevation-card-rest"
    >
      <TableContainer stickyHeader flush>
        <Table className="table-fixed">
          <colgroup>
            <col />
            <col className="w-24" />
            <col className="w-32" />
            <col className="w-36" />
            <col className="w-14" />
          </colgroup>
          <TableHead>
            <tr>
              <TableHeaderCell>{t('rapid.colItem')}</TableHeaderCell>
              <TableHeaderCell align="end">{t('rapid.colQty')}</TableHeaderCell>
              <TableHeaderCell align="end">{t('rapid.colRate')}</TableHeaderCell>
              <TableHeaderCell align="end">{t('rapid.colAmount')}</TableHeaderCell>
              <TableActionsHeaderCell />
            </tr>
          </TableHead>
          <TableBody>
            {lines.map((line) => (
              <PosRapidEntryRow key={line.productId} line={line} entry={entry} canOverridePrice={canOverridePrice} disabled={isLocked} />
            ))}
            <PosRapidSearchRow entry={entry} searchInputRef={searchInputRef} />
          </TableBody>
        </Table>
      </TableContainer>

      <footer className="flex shrink-0 items-center justify-between gap-4 border-t border-ui-border-base px-6 py-2.5 text-sm">
        {issueMessage ? (
          <p role="alert" data-pos-rapid-issue="true" className="min-w-0 font-medium text-ui-fg-error">
            {issueMessage}
          </p>
        ) : (
          <p className="min-w-0 truncate text-ui-fg-muted">{t('rapid.hint')}</p>
        )}
        <p className="flex shrink-0 items-baseline gap-2 text-ui-fg-subtle">
          <span>{t('rapid.subtotal')}</span>
          <span data-pos-rapid-subtotal="true" className="font-mono-num font-medium text-ui-fg-base" dir="ltr">
            {subtotal}
          </span>
        </p>
      </footer>
    </section>
  );
}
