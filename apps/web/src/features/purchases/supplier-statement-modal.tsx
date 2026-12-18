import { useCanDeliver } from '../../app/review-mode';
import { useState } from 'react';
import { useTenantQuery } from '../../app/use-tenant-query';
import { FileText, ListTree, MessageCircle, Table2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatCurrency, formatDisplayCurrency, isolateLtr } from '../../app/format-currency';
import { currentMonthPeriod, isoYearMonth, monthDateRange } from '../../app/format-date';
import { requestJson } from '../../app/http-client';
import { useLocale } from '../../app/locale-context';
import { buildWhatsAppShareUrl } from '../../app/whatsapp-share';
import { Badge } from '../../components/ui/badge';
import { Button, buttonClasses } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { PdfDocumentViewer } from '../../components/ui/pdf-document-viewer';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { SupplierStatementTable, type SupplierStatementRowDto } from './supplier-statement-table';

interface SupplierStatementDto {
  org?: { currency?: string };
  supplier: { id: string; accountNumber: string; name: string; phone: string; currencyCode?: string };
  broughtForward: number;
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
  openByUnit?: Array<{ unitId: string; unitName: string; remaining: number }>;
  openByCurrency?: Array<{ currencyCode: string; remainingTxn: number; remainingBase: number }>;
  rows: SupplierStatementRowDto[];
}

export interface SupplierStatementModalProps {
  supplierId: string | null;
  onClose: () => void;
}

function SupplierStatementContent({ supplierId, onClose }: { supplierId: string; onClose: () => void }) {
  const { currencyPrefix } = useLocale();
  const canDeliver = useCanDeliver();
  const { t } = useTranslation(['purchases', 'sales', 'common']);
  const [viewMode, setViewMode] = useState<'table' | 'pdf'>('table');
  const [detailed, setDetailed] = useState(true);
  const [initialPeriod] = useState(currentMonthPeriod);
  const [monthValue, setMonthValue] = useState(initialPeriod.month);
  const [fromDate, setFromDate] = useState(initialPeriod.from);
  const [toDate, setToDate] = useState(initialPeriod.to);
  const thisMonth = isoYearMonth(0);
  const lastMonth = isoYearMonth(-1);

  function applyMonth(ym: string) {
    setMonthValue(ym);

    if (!ym) {
      setFromDate('');
      setToDate('');

      return;
    }

    const r = monthDateRange(ym);

    setFromDate(r.from);
    setToDate(r.to);
  }

  function setBound(setter: (val: string) => void, val: string) {
    setMonthValue('');
    setter(val);
  }

  const qs = new URLSearchParams(
    Object.entries({ fromDate, toDate, detailed: detailed ? '1' : '' }).filter(([, value]) => value)
  );
  const querySuffix = qs.toString() ? `?${qs.toString()}` : '';
  const stmtQuery = useTenantQuery({
    queryKey: ['supplier-statement', supplierId, fromDate, toDate, detailed],
    queryFn: () => requestJson<SupplierStatementDto>(`/api/purchases/suppliers/${encodeURIComponent(supplierId)}/statement${querySuffix}`),
  });

  const data = stmtQuery.data;
  const pdfUrl = `/api/purchases/suppliers/${encodeURIComponent(supplierId)}/statement/pdf${querySuffix}`;
  const waUrl = canDeliver && data?.supplier.phone
    ? buildWhatsAppShareUrl(data.supplier.phone, t('statement.share', {
        name: data.supplier.name, account: data.supplier.accountNumber, amount: formatCurrency(data.closingBalance, currencyPrefix),
      }))
    : null;
  const baseCurrency = (data?.org?.currency || 'PKR').toUpperCase();
  const showOpenByUnit = !toDate && Boolean(data?.openByUnit && data.openByUnit.length > 0);
  const showOpenByCurrency = !toDate && Boolean(data?.openByCurrency && data.openByCurrency.some((b) => b.currencyCode.toUpperCase() !== baseCurrency));

  return (
    <SheetDialog
      isOpen onClose={onClose} size="2xl" layout="fill"
      title={data ? t('statement.titleNamed', { name: data.supplier.name }) : t('statement.title')}
      subtitle={data ? t('statement.subtitle', { account: isolateLtr(data.supplier.accountNumber), amount: isolateLtr(formatDisplayCurrency(data.closingBalance, currencyPrefix)) }) : undefined}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        <div className="flex shrink-0 flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-full sm:w-40">
              <Input type="month" label={t('sales:statement.monthLabel')} value={monthValue} onChange={(e) => applyMonth(e.target.value)} className="w-full" />
            </div>
            <div className="w-[calc(50%-0.25rem)] sm:w-36">
              <Input type="date" label={t('common:fields.from')} value={fromDate} onChange={(e) => setBound(setFromDate, e.target.value)} className="w-full" />
            </div>
            <div className="w-[calc(50%-0.25rem)] sm:w-36">
              <Input type="date" label={t('common:fields.to')} value={toDate} onChange={(e) => setBound(setToDate, e.target.value)} className="w-full" />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
              <Button size="xs" variant={monthValue === thisMonth ? 'dark' : 'outline'} onClick={() => applyMonth(thisMonth)}>{t('sales:statement.thisMonth')}</Button>
              <Button size="xs" variant={monthValue === lastMonth ? 'dark' : 'outline'} onClick={() => applyMonth(lastMonth)}>{t('sales:statement.lastMonth')}</Button>
              <Button size="xs" variant={!fromDate && !toDate ? 'dark' : 'outline'} onClick={() => applyMonth('')}>{t('sales:statement.allTime')}</Button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
            <Button size="xs" variant={detailed ? 'primary' : 'outline'} onClick={() => setDetailed((v) => !v)}>
              <ListTree className="size-3.5" /> {t('sales:statement.detailedItems')}
            </Button>
            <Button size="xs" variant={viewMode === 'table' ? 'dark' : 'outline'} onClick={() => setViewMode('table')}>
              <Table2 className="size-3.5" /> {t('actions.table')}
            </Button>
            <Button size="xs" variant={viewMode === 'pdf' ? 'dark' : 'outline'} onClick={() => setViewMode('pdf')}>
              <FileText className="size-3.5" /> {t('actions.officialPdf')}
            </Button>
            {waUrl && (
              <a href={waUrl} target="_blank" rel="noreferrer" className={buttonClasses('outline', 'xs')}>
                <MessageCircle className="size-3.5 text-emerald-600 dark:text-emerald-400" /> {t('actions.whatsapp')}
              </a>
            )}
          </div>
        </div>

        {stmtQuery.isError && (
          <QueryErrorState title={t('statement.loadFailed')} error={stmtQuery.error} onRetry={() => void stmtQuery.refetch()} />
        )}

        {(showOpenByUnit || showOpenByCurrency) && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-ui-bg-subtle px-3.5 py-2 text-sm shadow-borders-base">
            {showOpenByUnit && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-medium text-ui-fg-subtle">{t('sales:statement.currentOpenByUnit')}</span>
                {(data?.openByUnit ?? []).map((u) => (
                  <Badge key={u.unitId} color="zinc" className="font-mono-num">
                    {u.unitName}: {formatDisplayCurrency(u.remaining, currencyPrefix)}
                  </Badge>
                ))}
              </div>
            )}
            {showOpenByCurrency && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-medium text-ui-fg-subtle">{t('statement.currentOpenByCurrency')}</span>
                {(data?.openByCurrency ?? []).map((b) => (
                  <span key={b.currencyCode} className="inline-flex items-center gap-1 rounded-md bg-ui-bg-base px-2 py-0.5 font-mono-num text-xs font-medium text-ui-fg-base shadow-borders-base">
                    <span>{formatDisplayCurrency(b.remainingTxn, b.currencyCode)}</span>
                    {b.currencyCode.toUpperCase() !== baseCurrency && <span className="font-normal text-ui-fg-muted">({formatDisplayCurrency(b.remainingBase, currencyPrefix)})</span>}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {viewMode === 'pdf' ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <PdfDocumentViewer pdfUrl={pdfUrl} filename={`${data?.supplier.accountNumber ?? 'supplier'}-statement.pdf`} sharePhone={data?.supplier.phone ?? undefined} />
          </div>
        ) : (
          <SupplierStatementTable
            fromDate={fromDate}
            broughtForward={data?.broughtForward ?? 0}
            totalDebit={data?.totalDebit ?? 0}
            totalCredit={data?.totalCredit ?? 0}
            closingBalance={data?.closingBalance ?? 0}
            rows={data?.rows ?? []}
            hasData={Boolean(data)}
            isPending={stmtQuery.isPending}
            currencyPrefix={currencyPrefix}
            baseCurrency={baseCurrency}
          />
        )}
      </div>
    </SheetDialog>
  );
}

export function SupplierStatementModal({ supplierId, onClose }: SupplierStatementModalProps) {
  if (!supplierId) {
    return null;
  }

  return <SupplierStatementContent key={supplierId} supplierId={supplierId} onClose={onClose} />;
}
