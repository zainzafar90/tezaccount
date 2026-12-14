import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { formatDisplayDate } from '../../app/format-date';
import { useLocale } from '../../app/locale-context';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader } from '../../components/ui/container';
import { DateText, useDateFormat } from '../../components/ui/date-text';
import { Input } from '../../components/ui/input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { StatusBadge } from '../../components/ui/status-badge';
import type { BusinessUnitSummary, InvoiceView } from './khata.types';

interface InvoiceSliceCardProps {
  invoice: InvoiceView;
  businessUnits: BusinessUnitSummary[];
}

function SliceProgress({ slice, colorHex }: { slice: InvoiceView['unitSlices'][number]; colorHex?: string }) {
  const { t } = useTranslation('ledger');
  const pctSettled = slice.original > 0
    ? Math.min(100, Math.round(((slice.paid + slice.credited) / slice.original) * 100))
    : 100;

  return (
    <div className="rounded-lg bg-ui-bg-subtle px-3 py-2 shadow-borders-base">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="truncate font-medium text-ui-fg-base">{slice.businessUnitName}</span>
        <span className="font-mono-num shrink-0 text-xs text-ui-fg-muted">
          {t('invoice.left', { amount: slice.remaining.toLocaleString() })}
        </span>
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-ui-border-base">
        <div className="h-full rounded-full" style={{ width: `${pctSettled}%`, backgroundColor: colorHex ?? '#10b981' }} />
      </div>
    </div>
  );
}

function InvoiceSliceCard({ invoice, businessUnits }: InvoiceSliceCardProps) {
  const { t } = useTranslation('ledger');
  const { currencyPrefix } = useLocale();
  const dateFormat = useDateFormat();
  const [expanded, setExpanded] = useState(invoice.balanceDue > 0);
  const Chevron = expanded ? ChevronDown : ChevronRight;

  return (
    <li>
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-start outline-none transition-colors hover:bg-ui-bg-base-hover focus-visible:bg-ui-bg-base-hover sm:px-6"
      >
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Chevron className={expanded ? 'size-4 text-ui-fg-muted' : 'size-4 text-ui-fg-muted rtl:rotate-180'} />
          <span className="font-mono-num text-sm font-medium text-ui-fg-base">{invoice.invoiceNumber}</span>
          <DateText value={invoice.invoiceDate} className="font-mono-num text-sm text-ui-fg-muted" />
          <StatusBadge status={invoice.status} />
        </span>
        <span className="font-mono-num text-sm">
          <span className="text-ui-fg-muted">{formatDisplayCurrency(invoice.total, currencyPrefix)}</span>
          {invoice.balanceDue > 0 && (
            <>
              {' · '}
              <span className="font-medium text-emerald-700 dark:text-emerald-400">
                {t('invoice.due', { amount: formatDisplayCurrency(invoice.balanceDue, currencyPrefix) })}
              </span>
            </>
          )}
        </span>
      </button>

      {expanded && (
        <div className="space-y-3 px-4 pb-4 sm:px-6 sm:ps-12">
          {invoice.unitSlices.length > 0 && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {invoice.unitSlices.map((slice) => (
                <SliceProgress
                  key={slice.businessUnitId}
                  slice={slice}
                  colorHex={businessUnits.find((unit) => unit.id === slice.businessUnitId)?.colorHex}
                />
              ))}
            </div>
          )}

          <ul className="divide-y divide-ui-border-base text-sm">
            {invoice.lines.map((line) => (
              <li key={line.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <span className="font-medium text-ui-fg-base">{line.productName}{line.serialNumber && ' · ' + line.serialNumber}</span>{' '}
                  <span className="text-ui-fg-muted">× {line.qty} ({line.businessUnitName})</span>
                </div>
                <div className="flex items-center gap-2">
                  {line.claimExpiresAt && (
                    <Badge color="emerald">{t('invoice.claimUntil', { date: formatDisplayDate(line.claimExpiresAt, dateFormat) })}</Badge>
                  )}
                  <span className="font-mono-num font-medium text-ui-fg-base">{formatDisplayCurrency(line.lineTotal, currencyPrefix)}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

export interface InvoiceSlicesPanelProps {
  customerId: string;
  invoices: InvoiceView[];
  businessUnits: BusinessUnitSummary[];
}

const PAGE_SIZE = 15;

export function InvoiceSlicesPanel({ customerId, invoices, businessUnits }: InvoiceSlicesPanelProps) {
  const { t } = useTranslation('ledger');
  const [month, setMonth] = useState('');
  const [page, setPage] = useState(0);
  const filtered = useMemo(() => {
    const all = [...invoices].reverse();

    return month ? all.filter((inv) => inv.invoiceDate.startsWith(month)) : all;
  }, [invoices, month]);
  const paged = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  useEffect(() => {
    setPage(0);
  }, [customerId, month]);

  return (
    <Container>
      <ContainerHeader
        title={`${t('combinedBillsTitle')} (${filtered.length})`}
        actions={(
          <>
            <div className="w-40">
              <Input type="month" aria-label={t('filterBillsByMonth')} value={month} onChange={(e) => setMonth(e.target.value)} />
            </div>
            {month && (
              <Button size="sm" variant="outline" onClick={() => setMonth('')}>
                {t('clearMonth')}
              </Button>
            )}
          </>
        )}
      />
      {paged.length > 0 ? (
        <ul className="divide-y divide-ui-border-base">
          {paged.map((invoice) => (
            <InvoiceSliceCard key={invoice.id} invoice={invoice} businessUnits={businessUnits} />
          ))}
        </ul>
      ) : (
        <p className="px-6 py-10 text-center text-sm text-ui-fg-muted">{t('invoice.empty')}</p>
      )}
      {filtered.length > PAGE_SIZE && (
        <PaginationBar flush page={page} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage} />
      )}
    </Container>
  );
}
