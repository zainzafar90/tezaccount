import { useState, type FormEvent } from 'react';
import { Building2, Calculator, Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { ActionMenu, type ActionMenuItem } from '../../components/ui/action-menu';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { SectionHeader } from '../../components/ui/section-header';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { StatusBadge } from '../../components/ui/status-badge';
import { TableContainer } from '../../components/ui/table-container';
import { hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { useOperationPrint } from '../manufacturing/use-operation-print';
import { FixedAssetDrawer, type FixedAssetDrawerKind } from './fixed-asset-drawer';
import type { FixedAssetsOverviewDto } from './fixed-assets.api';
import { useFixedAssetsMutations, useFixedAssetsOverview } from './fixed-assets.queries';

type AssetRow = FixedAssetsOverviewDto['assets'][number];

export function FixedAssetsPage() {
  const { currencyPrefix } = useLocale();
  const { t } = useTranslation(['fixed-assets', 'common']);
  const [drawerKind, setDrawerKind] = useState<FixedAssetDrawerKind | null>(null);
  const [disposing, setDisposing] = useState<AssetRow | null>(null);
  const [disposalDate, setDisposalDate] = useState('');
  const [proceedsMajor, setProceedsMajor] = useState('');
  const query = useFixedAssetsOverview();
  const { data: session } = useSessionQuery();
  const print = useOperationPrint(query.data?.hideCostAndMargin);
  const { dispose } = useFixedAssetsMutations();

  if (query.isPending && !query.data) {
    return <PageSkeleton variant="table" label={t('loading')} />;
  }

  if (query.isError || !query.data) {
    return (
      <div className="rounded-lg border border-rose-500/20 bg-rose-500/10 p-4 text-[13px] text-rose-700 dark:text-rose-300">
        {t('loadFailed')}
      </div>
    );
  }

  const data = query.data;
  const hideCost = Boolean(data.hideCostAndMargin);
  const canRegister = hasSessionPermission(session, 'asset_register', 'add');
  const canRunDep = hasSessionPermission(session, 'depreciation_runs', 'add') && !hideCost;
  const canDispose = hasSessionPermission(session, 'asset_disposals', 'add') && !hideCost;
  const formatAmount = (value: number) => (hideCost ? 'Hidden' : formatDisplayCurrency(value, currencyPrefix));

  function openDispose(asset: AssetRow) {
    setDisposing(asset);
    setDisposalDate(data.today);
    setProceedsMajor(String(asset.netBookValue));
  }

  async function submitDispose(e: FormEvent) {
    e.preventDefault();

    if (!disposing) {
      return;
    }

    try {
      const res = await dispose.mutateAsync({
        id: disposing.id,
        body: { disposalDate: disposalDate || data.today, proceedsMajor: proceedsMajor.trim() || '0' },
      });

      toast.success(t('toast.disposed', { assetCode: res.asset.assetCode }));
      setDisposing(null);
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title={t('title')}
        subtitle={t('subtitle')}
        badge={<Badge color="sky"><Building2 className="size-3" /> {t('activeAssets', { count: data.summary.activeCount })}</Badge>}
        actions={
          (canRunDep || canRegister) ? (
            <div className="flex flex-wrap gap-2">
              {canRunDep && (
                <Button size="sm" variant="outline" onClick={() => setDrawerKind('depreciation')}>
                  <Calculator className="size-3.5" /> {t('runDepreciation')}
                </Button>
              )}
              {canRegister && (
                <Button size="sm" variant="primary" onClick={() => setDrawerKind('register')}>
                  <Plus className="size-3.5" /> {t('registerAsset')}
                </Button>
              )}
            </div>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          { label: t('summary.grossCost'), val: formatAmount(data.summary.totalCost), cls: 'text-[var(--ui-fg-base)]' },
          { label: t('summary.accumulatedDep'), val: formatAmount(data.summary.totalAccumulatedDep), cls: 'text-amber-600 dark:text-amber-400' },
          { label: t('summary.bookValue'), val: formatAmount(data.summary.totalNetBookValue), cls: 'text-emerald-600 dark:text-emerald-400' },
        ].map((card) => (
          <div key={card.label} className="ui-card p-3.5">
            <div className="text-xs text-[var(--ui-fg-muted)]">{card.label}</div>
            <div className={`mt-1 font-mono-num text-lg font-medium ${card.cls}`}>{card.val}</div>
          </div>
        ))}
      </div>

      <TableContainer>
        <table className="w-full min-w-[780px] table-fixed text-start">
          <colgroup>
            <col style={{ width: '28%' }} /><col style={{ width: '14%' }} /><col style={{ width: '13%' }} />
            <col style={{ width: '14%' }} /><col style={{ width: '13%' }} /><col style={{ width: '11%' }} /><col style={{ width: 84 }} />
          </colgroup>
          <thead>
            <tr>
              <th className="px-3.5 py-2.5 text-start">{t('columns.asset')}</th>
              <th className="px-3.5 py-2.5 text-start">{t('columns.method')}</th>
              <th className="px-3.5 py-2.5 text-end">{t('columns.cost')}</th>
              <th className="px-3.5 py-2.5 text-end">{t('columns.accumulatedDep')}</th>
              <th className="px-3.5 py-2.5 text-end">{t('columns.nbv')}</th>
              <th className="px-3.5 py-2.5 text-start">{t('common:fields.status')}</th>
              <th className="ui-actions px-3.5 py-2.5 text-end" aria-label={t('common:fields.actions')} />
            </tr>
          </thead>
          <tbody>
            {data.assets.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-[13px] text-[var(--ui-fg-muted)]">{t('empty')}</td>
              </tr>
            ) : (
              data.assets.map((a) => {
                const items: ActionMenuItem[] = [];

                if (a.status !== 'disposed' && canDispose) {
                  items.push({ label: t('dispose'), icon: <Trash2 />, danger: true, onClick: () => openDispose(a) });
                }

                return (
                  <tr key={a.id}>
                    <td className="px-3.5 py-2">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-medium text-[var(--ui-fg-base)]" title={a.name}>{a.name}</span>
                        {a.category && <Badge color="zinc">{a.category}</Badge>}
                        {a.sourceBillNumber && <Badge color="sky">{a.sourceBillNumber}</Badge>}
                      </div>
                      <p className="font-mono-num truncate text-xs text-[var(--ui-fg-muted)]">
                        {a.assetCode} · {t('acquired')} {a.acquisitionDate}{a.branchName ? ` · ${a.branchName}` : ''}
                      </p>
                    </td>
                    <td className="px-3.5 py-2 uppercase">
                      <div className="text-[var(--ui-fg-base)]">{a.method} ({a.usefulLifeMonths}m)</div>
                      {a.depreciationStartPolicy === 'pro_rata' && <div className="text-[11px] normal-case text-[var(--ui-fg-muted)]">Pro-rata first month</div>}
                    </td>
                    <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-end text-[var(--ui-fg-base)]">{formatAmount(a.cost)}</td>
                    <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-end">
                      <div>{formatAmount(a.accumulatedDep)}</div>
                      {!hideCost && (a.openingAccumulatedDep ?? 0) > 0 && (
                        <div className="text-[11px] text-[var(--ui-fg-muted)]">Opening: {formatDisplayCurrency(a.openingAccumulatedDep ?? 0, currencyPrefix)}</div>
                      )}
                    </td>
                    <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-end font-medium text-[var(--ui-fg-base)]">{formatAmount(a.netBookValue)}</td>
                    <td className="whitespace-nowrap px-3.5 py-2"><StatusBadge status={a.status} label={a.status === 'disposed' ? t('disposed') : undefined} /></td>
                    <td className="whitespace-nowrap px-3.5 py-2 text-end">
                      <div className="inline-flex items-center justify-end gap-0.5">
                        {print.button('FA', a.id, a.assetCode)}
                        <ActionMenu variant="icon" ariaLabel={`${t('common:fields.actions')} ${a.assetCode}`} items={items} />
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </TableContainer>

      {print.preview}
      <FixedAssetDrawer kind={drawerKind} data={data} onClose={() => setDrawerKind(null)} />

      <SheetDialog
        isOpen={Boolean(disposing)}
        onClose={() => setDisposing(null)}
        title={disposing ? `Dispose ${disposing.assetCode} · ${disposing.name}` : t('dispose')}
        subtitle="Posts disposal journal, derecognizes accumulated depreciation, and books gain or loss."
        size="md"
      >
        <form className="space-y-4" onSubmit={(e) => void submitDispose(e)}>
          <div className="grid grid-cols-2 gap-3">
            <Input type="date" label="Disposal Date" value={disposalDate} onChange={(e) => setDisposalDate(e.target.value)} required />
            <Input label={`Sale Proceeds (${currencyPrefix})`} value={proceedsMajor} onChange={(e) => setProceedsMajor(e.target.value)} isMono required />
          </div>
          {disposing && (
            <p className="rounded-md bg-[var(--ui-bg-subtle)] px-3 py-2 font-mono-num text-xs text-[var(--ui-fg-subtle)]">
              Current Net Book Value: {formatDisplayCurrency(disposing.netBookValue, currencyPrefix)}
            </p>
          )}
          <div className="flex justify-end gap-2 border-t border-[var(--ui-border-base)] pt-3">
            <Button type="button" variant="outline" onClick={() => setDisposing(null)}>{t('common:actions.cancel')}</Button>
            <Button type="submit" variant="danger" disabled={dispose.isPending}>
              {dispose.isPending ? t('common:states.saving') : t('dispose')}
            </Button>
          </div>
        </form>
      </SheetDialog>
    </div>
  );
}
