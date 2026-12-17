import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { Badge } from '../../components/ui/badge';
import { DateText } from '../../components/ui/date-text';
import { Input } from '../../components/ui/input';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { Table, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { useStockAdjustmentDetail } from './warehouses.queries';

export interface StockAdjustmentDetailDrawerProps {
  adjustmentId: string | null;
  currencyPrefix: string;
  onClose: () => void;
}

export function StockAdjustmentDetailDrawer({ adjustmentId, currencyPrefix, onClose }: StockAdjustmentDetailDrawerProps) {
  const { t } = useTranslation(['inventory', 'common']);
  const [filter, setFilter] = useState('');
  const query = useStockAdjustmentDetail(adjustmentId);
  const data = query.data;
  const lines = useMemo(() => {
    const all = data?.lines ?? [];
    const q = filter.trim().toLowerCase();

    if (!q) {
      return all;
    }

    return all.filter((line) =>
      `${line.productCode} ${line.productName} ${line.warehouseName} ${line.lotCode ?? ''} ${line.serialNumber ?? ''}`.toLowerCase().includes(q)
    );
  }, [data?.lines, filter]);

  const adj = data?.adjustment;
  const subtitle = adj
    ? `${adj.direction === 'in' ? t('adjustments.stockIn') : t('adjustments.stockOut')} · ${adj.date}`
    : undefined;

  return (
    <SheetDialog
      isOpen={Boolean(adjustmentId)}
      onClose={() => {
        setFilter('');
        onClose();
      }}
      size="xl"
      title={adj ? `${t('adjustments.detailTitle')} · ${adj.voucherNo}` : t('adjustments.detailTitle')}
      subtitle={subtitle}
    >
      {query.isPending && <p className="py-8 text-center text-sm text-ui-fg-muted">{t('adjustments.loading')}</p>}
      {query.isError && <QueryErrorState title={t('adjustments.loadFailed')} error={query.error} onRetry={() => void query.refetch()} />}

      {data && adj && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-ui-border-base bg-ui-bg-subtle p-3">
              <p className="text-xs text-ui-fg-muted">{t('adjustments.columns.type')}</p>
              <div className="mt-1">
                <Badge color={adj.direction === 'in' ? 'emerald' : 'amber'}>
                  {adj.direction === 'in' ? t('adjustments.stockIn') : t('adjustments.stockOut')}
                </Badge>
              </div>
            </div>
            <div className="rounded-lg border border-ui-border-base bg-ui-bg-subtle p-3">
              <p className="text-xs text-ui-fg-muted">{t('adjustments.columns.date')}</p>
              <p className="mt-1 font-mono-num text-sm font-semibold text-ui-fg-base"><DateText value={adj.date} /></p>
            </div>
            <div className="rounded-lg border border-ui-border-base bg-ui-bg-subtle p-3">
              <p className="text-xs text-ui-fg-muted">{t('adjustments.itemsCount', { count: adj.itemCount })}</p>
              <p className="mt-1 font-mono-num text-sm font-semibold text-ui-fg-base">{t('adjustments.totalQty', { qty: adj.totalQty })}</p>
            </div>
            <div className="rounded-lg border border-ui-border-base bg-ui-bg-subtle p-3">
              <p className="text-xs text-ui-fg-muted">{t('adjustments.columns.value')}</p>
              <p className="mt-1 font-mono-num text-sm font-semibold text-ui-fg-base">
                {adj.totalValue === null ? t('adjustments.hidden') : formatDisplayCurrency(adj.totalValue, currencyPrefix)}
              </p>
            </div>
          </div>

          {(adj.reference || adj.memo) && (
            <div className="rounded-lg border border-ui-border-base bg-ui-bg-subtle px-3 py-2 text-xs text-ui-fg-subtle">
              {[adj.reference, adj.memo && adj.memo !== adj.reference ? adj.memo : ''].filter(Boolean).join(' · ')}
            </div>
          )}

          {data.lines.length > 5 && (
            <Input
              aria-label={t('adjustments.filterItems')}
              placeholder={t('adjustments.filterItems')}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          )}

          <div className="max-h-[52vh] overflow-auto rounded-lg border border-ui-border-base">
            <Table>
              <TableHead>
                <tr>
                  <TableHeaderCell>{t('adjustments.columns.item')}</TableHeaderCell>
                  <TableHeaderCell>{t('adjustments.detailWarehouse')}</TableHeaderCell>
                  <TableHeaderCell>{t('adjustments.detailLot')}</TableHeaderCell>
                  <TableHeaderCell align="end">{t('common:fields.quantity')}</TableHeaderCell>
                  {!data.hideCostAndMargin && (
                    <>
                      <TableHeaderCell align="end">{t('adjustments.detailUnitCost')}</TableHeaderCell>
                      <TableHeaderCell align="end">{t('adjustments.columns.value')}</TableHeaderCell>
                    </>
                  )}
                </tr>
              </TableHead>
              <TableBody>
                {lines.length === 0 && <TableEmptyRow colSpan={data.hideCostAndMargin ? 4 : 6}>{t('adjustments.empty')}</TableEmptyRow>}
                {lines.map((line, idx) => (
                  <TableRow key={`${line.productCode}-${line.lotCode ?? idx}-${idx}`}>
                    <TableCell>
                      <p className="font-mono-num text-xs text-ui-fg-muted">{line.productCode}</p>
                      <p className="font-medium text-ui-fg-base">{line.productName}</p>
                    </TableCell>
                    <TableCell className="text-ui-fg-subtle">{line.warehouseName}</TableCell>
                    <TableCell className="font-mono-num text-xs text-ui-fg-muted">
                      {[line.lotCode, line.serialNumber].filter(Boolean).join(' · ') || '—'}
                    </TableCell>
                    <TableCell isNumeric className="font-mono-num font-medium text-ui-fg-base">{line.qty}</TableCell>
                    {!data.hideCostAndMargin && (
                      <>
                        <TableCell isNumeric className="font-mono-num text-ui-fg-subtle">
                          {line.unitCost === null ? '—' : formatDisplayCurrency(line.unitCost, currencyPrefix)}
                        </TableCell>
                        <TableCell isNumeric className="font-mono-num font-medium text-ui-fg-base">
                          {line.lineValue === null ? '—' : formatDisplayCurrency(line.lineValue, currencyPrefix)}
                        </TableCell>
                      </>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {!data.hideCostAndMargin && data.journalLines.length > 0 && (
            <details className="rounded-lg border border-ui-border-base bg-ui-bg-subtle p-3">
              <summary className="cursor-pointer text-xs font-semibold text-ui-fg-base">
                {t('adjustments.journalBreakdown', { count: data.journalLines.length })}
              </summary>
              <div className="mt-2 max-h-48 overflow-auto">
                <Table>
                  <TableHead>
                    <tr>
                      <TableHeaderCell>{t('common:fields.account')}</TableHeaderCell>
                      <TableHeaderCell align="end">{t('adjustments.detailDebit')}</TableHeaderCell>
                      <TableHeaderCell align="end">{t('adjustments.detailCredit')}</TableHeaderCell>
                    </tr>
                  </TableHead>
                  <TableBody>
                    {data.journalLines.map((jl, idx) => (
                      <TableRow key={`${jl.code}-${idx}`}>
                        <TableCell className="text-xs">
                          <span className="font-mono-num text-ui-fg-muted">{jl.code}</span> · {jl.account}
                        </TableCell>
                        <TableCell isNumeric className="font-mono-num text-xs">{jl.debit > 0 ? formatDisplayCurrency(jl.debit, currencyPrefix) : '—'}</TableCell>
                        <TableCell isNumeric className="font-mono-num text-xs">{jl.credit > 0 ? formatDisplayCurrency(jl.credit, currencyPrefix) : '—'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </details>
          )}
        </div>
      )}
    </SheetDialog>
  );
}
