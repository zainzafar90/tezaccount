import { HandCoins, Printer } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Badge, StatusDot } from '../../components/ui/badge';
import { DateText } from '../../components/ui/date-text';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Table,
  TableActionsCell,
  TableActionsHeaderCell,
  TableBody,
  TableCell,
  TableEmptyRow,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { FixedAssetRow } from './fixed-asset-dispose-dialog';

const MONEY = 'w-40 min-w-40';

export interface FixedAssetsTableProps {
  assets: FixedAssetRow[];
  emptyMessage: string;
  hideCost: boolean;
  canPrint: boolean;
  canDispose: boolean;
  onPrint: (asset: FixedAssetRow) => void;
  onDispose: (asset: FixedAssetRow) => void;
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
