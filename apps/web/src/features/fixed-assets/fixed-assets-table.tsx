import { useState, type FormEvent } from 'react';
import { HandCoins, Printer } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Badge, StatusDot } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { DateText } from '../../components/ui/date-text';
import { Input } from '../../components/ui/input';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { FixedAssetRow } from './fixed-assets.api';
import { useFixedAssetsMutations } from './fixed-assets.queries';

const MONEY = 'w-40 min-w-40';

interface FixedAssetsTableProps {
  assets: FixedAssetRow[];
  emptyMessage: string;
  hideCost: boolean;
  canPrint: boolean;
  canDispose: boolean;
  onPrint: (asset: FixedAssetRow) => void;
  onDispose: (asset: FixedAssetRow) => void;
}

export function FixedAssetDisposeDialog({ asset, today, onClose }: { asset: FixedAssetRow; today: string; onClose: () => void }) {
  const { t } = useTranslation(['fixed-assets', 'common']);
  const { currencyPrefix } = useLocale();
  const { dispose } = useFixedAssetsMutations();
  const [disposalDate, setDisposalDate] = useState(today);
  const [proceedsMajor, setProceedsMajor] = useState(String(asset.netBookValue));

  async function submitDispose(e: FormEvent) {
    e.preventDefault();

    try {
      const res = await dispose.mutateAsync({
        id: asset.id,
        body: { disposalDate: disposalDate || today, proceedsMajor: proceedsMajor.trim() || '0' },
      });

      toast.success(t('toast.disposed', { assetCode: res.asset.assetCode }));
      onClose();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  return (
    <SheetDialog
      isOpen onClose={onClose} size="md"
      title={t('disposeDialog.title', { assetCode: asset.assetCode, name: asset.name })} subtitle={t('disposeDialog.subtitle')}
    >
      <form className="space-y-4" onSubmit={(e) => void submitDispose(e)}>
        <div className="grid grid-cols-2 gap-3">
          <Input type="date" label={t('disposeDialog.date')} value={disposalDate} onChange={(e) => setDisposalDate(e.target.value)} required />
          <Input
            label={t('disposeDialog.proceeds', { currency: currencyPrefix })} value={proceedsMajor}
            onChange={(e) => setProceedsMajor(e.target.value)} isMono required
          />
        </div>
        <p className="rounded-lg bg-ui-bg-subtle px-3 py-2 font-mono-num text-xs text-ui-fg-subtle">
          {t('disposeDialog.currentNbv', { amount: formatDisplayCurrency(asset.netBookValue, currencyPrefix) })}
        </p>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button type="submit" variant="danger" disabled={dispose.isPending}>{dispose.isPending ? t('common:states.saving') : t('dispose')}</Button>
        </div>
      </form>
    </SheetDialog>
  );
}

function AssetStatus({ status }: { status: string }) {
  const { t } = useTranslation('fixed-assets');

  if (status === 'disposed') {
    return <StatusDot color="zinc">{t('disposed')}</StatusDot>;
  }

  if (status === 'fully_depreciated') {
    return <StatusDot color="sky">{t('fullyDepreciated')}</StatusDot>;
  }

  return <StatusBadge status={status} />;
}

export function FixedAssetsTable({ assets, emptyMessage, hideCost, canPrint, canDispose, onPrint, onDispose }: FixedAssetsTableProps) {
  const { t } = useTranslation(['fixed-assets', 'common']);
  const { currencyPrefix } = useLocale();
  const formatAmount = (value: number) => (hideCost ? t('hidden') : formatDisplayCurrency(value, currencyPrefix));

  return (
    <TableContainer flush>
      <Table>
        <TableHead>
          <tr>
            <TableHeaderCell className="min-w-64">{t('columns.asset')}</TableHeaderCell>
            <TableHeaderCell className="w-44 min-w-44">{t('columns.method')}</TableHeaderCell>
            <TableHeaderCell align="end" className={MONEY}>{t('columns.cost')}</TableHeaderCell>
            <TableHeaderCell align="end" className={MONEY}>{t('columns.accumulatedDep')}</TableHeaderCell>
            <TableHeaderCell align="end" className={MONEY}>{t('columns.nbv')}</TableHeaderCell>
            <TableHeaderCell className="w-40 min-w-40">{t('common:fields.status')}</TableHeaderCell>
            <TableActionsHeaderCell />
          </tr>
        </TableHead>
        <TableBody>
          {assets.length === 0 && <TableEmptyRow colSpan={7}>{emptyMessage}</TableEmptyRow>}
          {assets.map((asset) => (
            <TableRow key={asset.id}>
              <TableCell className="min-w-64">
                <div className="w-0 min-w-full">
                  <div className="flex items-center gap-1.5 overflow-hidden">
                    <span className="max-w-full shrink-0 truncate font-medium text-ui-fg-base" title={asset.name}>{asset.name}</span>
                    {asset.category && <Badge color="zinc">{asset.category}</Badge>}
                    {asset.sourceBillNumber && <Badge color="sky">{asset.sourceBillNumber}</Badge>}
                  </div>
                  <div className="truncate font-mono-num text-xs text-ui-fg-muted">
                    {asset.assetCode} · {t('acquired')} <DateText value={asset.acquisitionDate} />
                    {asset.branchName ? ` · ${asset.branchName}` : ''}
                  </div>
                </div>
              </TableCell>
              <TableCell>
                <div>{t('methodLife', { method: asset.method.toUpperCase(), count: asset.usefulLifeMonths })}</div>
                {asset.depreciationStartPolicy === 'pro_rata' && <div className="text-xs text-ui-fg-muted">{t('proRata')}</div>}
              </TableCell>
              <TableCell isNumeric>{formatAmount(asset.cost)}</TableCell>
              <TableCell isNumeric>
                <div>{formatAmount(asset.accumulatedDep)}</div>
                {!hideCost && (asset.openingAccumulatedDep ?? 0) > 0 && (
                  <div className="text-xs text-ui-fg-muted">
                    {t('openingDep', { amount: formatDisplayCurrency(asset.openingAccumulatedDep ?? 0, currencyPrefix) })}
                  </div>
                )}
              </TableCell>
              <TableCell isNumeric className="font-medium text-ui-fg-base">{formatAmount(asset.netBookValue)}</TableCell>
              <TableCell><AssetStatus status={asset.status} /></TableCell>
              <TableActionsCell>
                <RowActionMenu
                  groups={[
                    [canPrint && { label: t('common:actions.print'), icon: <Printer />, onClick: () => onPrint(asset) }],
                    [canDispose && asset.status !== 'disposed' && { label: t('dispose'), icon: <HandCoins />, danger: true, onClick: () => onDispose(asset) }],
                  ]}
                />
              </TableActionsCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
