import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader } from '../../components/ui/container';
import { Input } from '../../components/ui/input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { InvoiceSliceCard } from './invoice-slice-card';
import type { BusinessUnitSummary, InvoiceView } from './khata.types';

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
