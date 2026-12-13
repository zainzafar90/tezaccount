import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { Badge } from '../../components/ui/badge';
import { Container, ContainerHeader } from '../../components/ui/container';
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { TopPartyRow } from './dashboard.api';
import { DashboardCardEmpty, DashboardCardLink } from './dashboard-card';

export interface DashboardPartyCardProps {
  title: string;
  actionLabel: string;
  emptyText: string;
  docKind: 'invoice' | 'bill';
  totalOpenBalance?: number;
  currencyPrefix: string;
  rows: TopPartyRow[];
  onAction: () => void;
  onSelectParty?: (partyId: string) => void;
}

const OPTIONAL_COLUMN = 'hidden sm:table-cell';

export function DashboardPartyCard({
  title,
  actionLabel,
  emptyText,
  docKind,
  totalOpenBalance,
  currencyPrefix,
  rows,
  onAction,
  onSelectParty,
}: DashboardPartyCardProps) {
  const { t } = useTranslation(['dashboard', 'common']);
  const visible = rows.slice(0, 8);
  const openTotal = totalOpenBalance && totalOpenBalance > 0 ? totalOpenBalance : null;
  const topSum = visible.reduce((acc, r) => acc + Math.max(0, r.balanceDue), 0);
  const topPct = openTotal ? Math.min(100, Math.round((topSum / openTotal) * 100)) : null;
  const isInvoice = docKind === 'invoice';

  return (
    <Container className="flex flex-col overflow-hidden">
      <ContainerHeader
        title={title}
        badge={topPct !== null && visible.length > 0 && (
          <Badge className="font-mono-num">{t('topShare', { count: visible.length, pct: topPct })}</Badge>
        )}
        actions={<DashboardCardLink label={actionLabel} onClick={onAction} />}
      />

      {visible.length === 0 ? (
        <DashboardCardEmpty description={emptyText} />
      ) : (
        <TableContainer flush className="flex-1">
          <Table>
            <TableHead>
              <tr>
                <TableHeaderCell>{isInvoice ? t('common:fields.customer') : t('common:fields.supplier')}</TableHeaderCell>
                <TableHeaderCell align="end" className={OPTIONAL_COLUMN}>
                  {isInvoice ? t('topParties.openInvoices') : t('topParties.openBills')}
                </TableHeaderCell>
                <TableHeaderCell align="end" className={OPTIONAL_COLUMN}>{t('topParties.share')}</TableHeaderCell>
                <TableHeaderCell align="end">{t('common:fields.balance')}</TableHeaderCell>
              </tr>
            </TableHead>
            <TableBody>
              {visible.map((row) => {
                const sharePct = openTotal ? Math.round((row.balanceDue / openTotal) * 100) : null;

                return (
                  <TableRow key={row.partyId} className="cursor-pointer" onClick={() => onSelectParty?.(row.partyId)}>
                    <TableCell className="min-w-[140px]">
                      {/* row handles click; button gives keyboard access */}
                      <button
                        type="button"
                        title={row.name}
                        className="block max-w-[160px] cursor-pointer truncate rounded-sm font-medium text-ui-fg-base outline-none hover:underline focus-visible:shadow-borders-focus sm:max-w-[240px]"
                      >
                        {row.name}
                      </button>
                    </TableCell>
                    <TableCell isNumeric className={OPTIONAL_COLUMN}>{row.openCount}</TableCell>
                    <TableCell isNumeric className={OPTIONAL_COLUMN}>{sharePct !== null && sharePct > 0 ? `${sharePct}%` : '—'}</TableCell>
                    <TableCell isNumeric className="font-medium text-ui-fg-base">
                      {formatDisplayCurrency(row.balanceDue, currencyPrefix)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Container>
  );
}
