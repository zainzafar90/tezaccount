import { useState } from 'react';
import { Download } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../app/api-error-message';
import { Button, buttonClasses } from '../../components/ui/button';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { MonthSelect } from '../../components/ui/month-select';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { AnnexH1Table, AnnexJTable } from './tax-annex-table';
import { annexPeriodQuery } from './tax.api';
import { useIrisAnnexH1, useIrisAnnexJ } from './tax.queries';

type AnnexKind = 'H1' | 'J';

const PAGE_SIZE = 25;

const TAB_BASE =
  'inline-flex shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full border border-transparent px-2.5 py-1 text-sm font-medium text-ui-fg-subtle outline-none transition-colors hover:text-ui-fg-base focus-visible:shadow-borders-focus';

const TAB_ACTIVE = 'bg-ui-bg-base text-ui-fg-base shadow-elevation-card-rest';

interface TaxAnnexSectionProps {
  isRegistered: boolean;
}

export function TaxAnnexSection({ isRegistered }: TaxAnnexSectionProps) {
  const { t } = useTranslation('tax');
  const [activeAnnex, setActiveAnnex] = useState<AnnexKind>('H1');
  const [month, setMonth] = useState('');
  const [page, setPage] = useState(0);
  const h1Query = useIrisAnnexH1(month);
  const jQuery = useIrisAnnexJ(month);
  const activeQuery = activeAnnex === 'H1' ? h1Query : jQuery;
  const rows = activeQuery.data?.rows ?? [];
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageStart = safePage * PAGE_SIZE;
  const canExport = isRegistered && Boolean(month);
  const exportLabel = t('annex.export', { annex: activeAnnex });
  const exportHref = `/api/tax/iris/annex-${activeAnnex === 'H1' ? 'h1' : 'j'}?${month ? annexPeriodQuery(month) : ''}&format=csv`;
  let emptyMessage = t('annex.empty');

  if (!month) {
    emptyMessage = t('annex.pickMonth');
  } else if (activeQuery.isError) {
    emptyMessage = apiErrorMessage(activeQuery.error);
  } else if (activeQuery.isPending) {
    emptyMessage = t('annex.loading');
  }

  function handleAnnexChange(next: AnnexKind) {
    setActiveAnnex(next);
    setPage(0);
  }

  function handleMonthChange(next: string) {
    setMonth(next);
    setPage(0);
  }

  return (
    <Container>
      <ContainerHeader
        title={t('annex.title')}
        actions={
          canExport ? (
            <a href={exportHref} className={buttonClasses('outline', 'sm')}>
              <Download className="size-4" />
              <span>{exportLabel}</span>
            </a>
          ) : (
            <Button size="sm" variant="outline" disabled>
              <Download className="size-4" />
              <span>{exportLabel}</span>
            </Button>
          )
        }
      />
      <ContainerSection className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label={t('annex.title')} className="flex min-w-0 items-center gap-1 overflow-x-auto py-0.5">
          {(['H1', 'J'] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              role="tab"
              aria-selected={activeAnnex === kind}
              onClick={() => handleAnnexChange(kind)}
              className={cn(TAB_BASE, activeAnnex === kind && TAB_ACTIVE)}
            >
              {kind === 'H1' ? t('annex.h1Tab') : t('annex.jTab')}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 text-sm text-ui-fg-subtle">
          <span className="whitespace-nowrap">{t('annex.period')}</span>
          <MonthSelect ariaLabel={t('annex.period')} value={month} onChange={handleMonthChange} className="w-44" />
        </div>
      </ContainerSection>
      {!isRegistered && (
        <ContainerSection className="py-3 text-sm text-amber-700 dark:text-amber-300">{t('annex.notRegistered')}</ContainerSection>
      )}
      {activeAnnex === 'H1' ? (
        <AnnexH1Table rows={h1Query.data?.rows.slice(pageStart, pageStart + PAGE_SIZE) ?? []} emptyMessage={emptyMessage} />
      ) : (
        <AnnexJTable rows={jQuery.data?.rows.slice(pageStart, pageStart + PAGE_SIZE) ?? []} emptyMessage={emptyMessage} />
      )}
      {month && <PaginationBar flush page={safePage} pageSize={PAGE_SIZE} total={rows.length} onPageChange={setPage} />}
    </Container>
  );
}
