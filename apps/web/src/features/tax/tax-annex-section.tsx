import { useState, type ReactNode } from 'react';
import { Download } from 'lucide-react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../app/api-error-message';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Badge } from '../../components/ui/badge';
import { Button, buttonClasses } from '../../components/ui/button';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { MonthSelect } from '../../components/ui/month-select';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { Table, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { annexPeriodQuery, type IrisAnnexH1Row, type IrisAnnexJRow } from './tax.api';
import { useIrisAnnexH1, useIrisAnnexJ } from './tax.queries';

type AnnexKind = 'H1' | 'J';

interface AnnexColumn<Row> {
  header: string;
  className: string;
  numeric?: boolean;
  cellClass?: string;
  cell: (row: Row, money: (value: number) => string) => ReactNode;
}

const PAGE_SIZE = 25;
const QTY = 'w-28 min-w-28';
const MONEY = 'w-40 min-w-40';

const TAB_BASE =
  'inline-flex shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full border border-transparent px-2.5 py-1 text-sm font-medium text-ui-fg-subtle outline-none transition-colors hover:text-ui-fg-base focus-visible:shadow-borders-focus';

const TAB_ACTIVE = 'bg-ui-bg-base text-ui-fg-base shadow-elevation-card-rest';

function nameCell(name: string) {
  return <div className="w-0 min-w-full truncate font-medium text-ui-fg-base" title={name}>{name}</div>;
}

function h1Columns(t: TFunction<['tax', 'common']>): AnnexColumn<IrisAnnexH1Row>[] {
  return [
    { header: t('annex.hsCode'), className: 'w-32 min-w-32', cellClass: 'font-mono-num', cell: (row) => (row.hsCode === 'MISSING' ? <Badge color="amber">{t('annex.missingHs')}</Badge> : row.hsCode) },
    { header: t('common:fields.product'), className: 'min-w-56', cellClass: 'min-w-56', cell: (row) => nameCell(row.productName) },
    { header: t('annex.purchased'), className: QTY, numeric: true, cell: (row) => row.purchasedQty },
    { header: t('annex.sold'), className: QTY, numeric: true, cell: (row) => row.soldQty },
    { header: t('annex.closing'), className: QTY, numeric: true, cell: (row) => row.closingQty },
    { header: t('annex.taxableSales'), className: MONEY, numeric: true, cell: (row, money) => money(row.soldTaxableValue) },
    { header: t('annex.outputGst'), className: MONEY, numeric: true, cell: (row, money) => money(row.outputSalesTax) },
  ];
}

function jColumns(t: TFunction<['tax', 'common']>): AnnexColumn<IrisAnnexJRow>[] {
  return [
    { header: t('common:fields.supplier'), className: 'min-w-56', cellClass: 'min-w-56', cell: (row) => nameCell(row.supplierName) },
    { header: t('annex.ntn'), className: 'w-36 min-w-36', cellClass: 'font-mono-num', cell: (row) => row.ntn },
    {
      header: t('common:fields.status'),
      className: 'w-32 min-w-32',
      cell: (row) => (
        <Badge color={row.filerStatus === 'Filer' ? 'emerald' : 'amber'}>
          {row.filerStatus === 'Filer' ? t('annex.filer') : t('annex.nonFiler')}
        </Badge>
      ),
    },
    { header: t('annex.bills'), className: QTY, numeric: true, cell: (row) => row.billCount },
    { header: t('annex.taxablePurchases'), className: MONEY, numeric: true, cell: (row, money) => money(row.taxablePurchases) },
    { header: t('annex.inputGst'), className: MONEY, numeric: true, cell: (row, money) => money(row.inputSalesTax) },
    { header: t('annex.whtWithheld'), className: MONEY, numeric: true, cell: (row, money) => money(row.whtWithheld) },
  ];
}

function AnnexTable<Row>({ columns, rows, rowKey, emptyMessage }: { columns: AnnexColumn<Row>[]; rows: Row[]; rowKey: (row: Row) => string; emptyMessage: ReactNode }) {
  const { currencyPrefix } = useLocale();
  const money = (value: number) => formatDisplayCurrency(value, currencyPrefix);

  return (
    <TableContainer flush>
      <Table>
        <TableHead>
          <tr>
            {columns.map((col) => <TableHeaderCell key={col.header} align={col.numeric ? 'end' : undefined} className={col.className}>{col.header}</TableHeaderCell>)}
          </tr>
        </TableHead>
        <TableBody>
          {rows.length === 0 && <TableEmptyRow colSpan={columns.length}>{emptyMessage}</TableEmptyRow>}
          {rows.map((row) => (
            <TableRow key={rowKey(row)}>
              {columns.map((col) => (
                <TableCell key={col.header} isNumeric={col.numeric} className={col.cellClass}>{col.cell(row, money)}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

export function TaxAnnexSection({ isRegistered }: { isRegistered: boolean }) {
  const { t } = useTranslation(['tax', 'common']);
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

  const exportContent = (
    <>
      <Download className="size-4" />
      <span>{exportLabel}</span>
    </>
  );

  return (
    <Container>
      <ContainerHeader
        title={t('annex.title')} actions={
          canExport
            ? <a href={exportHref} className={buttonClasses('outline', 'sm')}>{exportContent}</a>
            : <Button size="sm" variant="outline" disabled>{exportContent}</Button>
        }
      />
      <ContainerSection className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label={t('annex.title')} className="flex min-w-0 items-center gap-1 overflow-x-auto py-0.5">
          {(['H1', 'J'] as const).map((kind) => (
            <button
              key={kind} type="button" role="tab" aria-selected={activeAnnex === kind}
              onClick={() => handleAnnexChange(kind)} className={cn(TAB_BASE, activeAnnex === kind && TAB_ACTIVE)}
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
        <AnnexTable columns={h1Columns(t)} rows={h1Query.data?.rows.slice(pageStart, pageStart + PAGE_SIZE) ?? []} rowKey={(row) => row.productCode} emptyMessage={emptyMessage} />
      ) : (
        <AnnexTable columns={jColumns(t)} rows={jQuery.data?.rows.slice(pageStart, pageStart + PAGE_SIZE) ?? []} rowKey={(row) => row.supplierCode} emptyMessage={emptyMessage} />
      )}
      {month && <PaginationBar flush page={safePage} pageSize={PAGE_SIZE} total={rows.length} onPageChange={setPage} />}
    </Container>
  );
}
