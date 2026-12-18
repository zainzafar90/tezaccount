import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useTenantQuery } from '../../app/use-tenant-query';
import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';
import { createReportTranslator, resolveReportVariant, sortReportRows, type ReportSort } from '@tezaccount/shared';
import { apiErrorMessage } from '../../app/api-error-message';
import { queryKeys } from '../../app/query-keys';
import { useMediaQuery } from '../../app/use-media-query';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { nextSortState } from '../../components/ui/sortable-header';
import { useReportLabels } from './report-labels';
import { QuotationDocumentLink, ReportResultTable, reportColumnWidth } from './report-result-table';
import { runReportEngineApi, type ReportColumn, type ReportRunResult, type RunReportPayload } from './reports.api';

type ReportsKey = ParseKeys<'reports'>;
type ReportRow = ReportRunResult['rows'][number];

const PAGE_SIZE = 50;

interface ResultProps {
  result: ReportRunResult;
  variance?: RunReportPayload;
  sort?: ReportSort;
  onSort?: (sort: ReportSort) => void;
}

export function ReportResultView({ result, sort, onSort, variance }: ResultProps) {
  const [customerId, setCustomerId] = useState<string>();
  const [page, setPage] = useState(0);
  const [position, setPosition] = useState<number>();
  const compact = useMediaQuery('(width < 48rem)');
  const rows = useMemo(() => sortReportRows(result.rows, sort), [result.rows, sort]);
  const { t } = useTranslation('reports');
  const labels = useReportLabels();
  const rt = useMemo(() => createReportTranslator((key, defaultValue, params) => t(key as ReportsKey, { defaultValue, ...params })), [t]);
  const cell = useMemo(() => rt.cellFor(result), [rt, result]);
  const text = (column: ReportColumn, row: ReportRow) => String(cell(column.key, row) ?? '—');
  const widths = useMemo(() => result.columns.map(column => reportColumnWidth({
    header: rt.column(column),
    numeric: column.type === 'number',
    values: result.rows.map(row => String(cell(column.key, row) ?? '—')),
  })), [result, rt, cell]);
  const hasLinks = resolveReportVariant(result.engineId, result.presetName) === 'sq_overbilled';
  const selected = position === undefined ? undefined : rows[position];
  const hint = rt.hint(result);

  function renderCell(column: ReportColumn, row: ReportRow) {
    const value = text(column, row);
    const id = row.customerId;

    if (column.type === 'number') {
      return <bdi dir="ltr">{value}</bdi>;
    }

    if (column.key === 'party' && variance && typeof id === 'string') {
      return (
        <button type="button" className="min-h-10 text-start font-medium text-emerald-700 underline dark:text-emerald-400"
          onClick={() => {
            setPosition(undefined);
            setCustomerId(id);
          }} aria-label={t('runner.variance.transactions', { name: value })}>
          {value}
        </button>
      );
    }

    return hasLinks ? <QuotationDocumentLink field={column.key} row={row} text={value} /> : value;
  }

  function inspect(index: number) {
    setPage(Math.floor(index / PAGE_SIZE));
    setPosition(index);
  }

  function changeSort(key: string) {
    const next = nextSortState(sort?.key ?? '', sort?.direction ?? 'asc', key);

    setPage(0);
    onSort?.({ key, direction: next.sortDir });
  }

  const totals = Object.entries(result.totals).map(([k, v]) => (
    <Badge key={k} color="zinc" className="font-mono-num">{rt.total(k)}: {typeof v === 'number' ? <bdi dir="ltr">{rt.totalValue(k, v)}</bdi> : rt.totalValue(k, v)}</Badge>
  ));

  return (
    <Container>
      <ContainerHeader
        title={rt.title(result)}
        subtitle={`${labels.presetLabel(result.engineId, result.presetName)} · ${t('result.rows', { count: result.rows.length })}`}
        actions={totals.length > 0 ? totals : undefined}
      />
      {result.rows.length === 0 ? (
        <ContainerSection className="py-10 text-center">
          <p className="text-sm font-medium text-ui-fg-base">
            {result.emptyReason === 'missing_prerequisite' ? t('result.setupNeeded') : t('result.noRecords')}
          </p>
          {hint && <p className="mx-auto mt-1 max-w-[60ch] text-sm text-ui-fg-muted">{hint}</p>}
        </ContainerSection>
      ) : (
        <>
          <ReportResultTable
            columns={result.columns} rows={rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)} offset={page * PAGE_SIZE}
            widths={widths} compact={compact} sort={sort} label={rt.column} text={text} render={renderCell}
            onSort={changeSort} onInspect={inspect}
          />
          <PaginationBar flush page={page} pageSize={PAGE_SIZE} total={rows.length} onPageChange={setPage} />
        </>
      )}
      {variance && customerId && (
        <VarianceTransactions scope={variance} customerId={customerId} close={() => setCustomerId(undefined)} />
      )}
      {selected && position !== undefined && (
        <ReportRowDetail
          title={rt.title(result)} columns={result.columns} row={selected} position={position} total={rows.length}
          label={rt.column} render={renderCell} onInspect={inspect} onClose={() => setPosition(undefined)}
        />
      )}
    </Container>
  );
}

function VarianceTransactions({ scope, customerId, close }: { scope: RunReportPayload; customerId: string; close: () => void }) {
  const { t } = useTranslation('reports');
  const [sort, setSort] = useState<ReportSort>();
  const payload = { ...scope, partyId: undefined, customerIds: [customerId], varianceDetail: true };
  const detail = useTenantQuery({
    queryKey: [...queryKeys.varianceTransactions, payload],
    queryFn: () => runReportEngineApi(payload),
    gcTime: 0,
  });

  return (
    <SheetDialog isOpen size="xl" layout="page" title={t('runner.variance.varianceDetail')} onClose={close}>
      {detail.isPending && <p role="status">{t('runner.variance.loading')}</p>}
      {detail.isError && <p role="alert">{apiErrorMessage(detail.error)}</p>}
      {detail.data && <ReportResultView result={detail.data.report} sort={sort} onSort={setSort} />}
    </SheetDialog>
  );
}

interface ReportRowDetailProps {
  title: string;
  columns: ReportColumn[];
  row: ReportRow;
  position: number;
  total: number;
  label: (column: ReportColumn) => string;
  render: (column: ReportColumn, row: ReportRow) => ReactNode;
  onInspect: (index: number) => void;
  onClose: () => void;
}

function ReportRowDetail({ title, columns, row, position, total, label, render, onInspect, onClose }: ReportRowDetailProps) {
  const { t } = useTranslation('reports');
  const { t: ui } = useTranslation('ui');

  return (
    <SheetDialog
      isOpen size="md" layout="page" title={title} onClose={onClose}
      subtitle={t('result.rowNumber', { number: position + 1, total })}
    >
      <dl className="min-h-0 flex-1 divide-y divide-ui-border-base overflow-y-auto">
        {columns.map(column => (
          <div key={column.key} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 text-base">
            <dt className="text-ui-fg-subtle">{label(column)}</dt>
            <dd className="min-w-0 font-medium wrap-anywhere text-ui-fg-base">
              {render(column, row)}
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 grid shrink-0 grid-cols-2 gap-3">
        <Button variant="outline" className="min-h-12" disabled={position === 0} onClick={() => onInspect(position - 1)}>
          <ChevronLeft className="size-4 rtl:rotate-180" /> {ui('pagination.previous')}
        </Button>
        <Button variant="outline" className="min-h-12" disabled={position === total - 1} onClick={() => onInspect(position + 1)}>
          {ui('pagination.next')} <ChevronRight className="size-4 rtl:rotate-180" />
        </Button>
      </div>
    </SheetDialog>
  );
}
