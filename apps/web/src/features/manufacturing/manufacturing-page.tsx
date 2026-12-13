import { useState, type FormEvent } from 'react';
import { CheckCircle2, Factory, Plus, Ship } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CURRENCY_BY_CODE } from '@tezaccount/shared';
import { apiErrorMessage } from '../../app/api-error-message';
import { formatDisplayCurrency } from '../../app/format-currency';
import { ActionMenu, type ActionMenuItem } from '../../components/ui/action-menu';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { SectionHeader } from '../../components/ui/section-header';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { StatusBadge } from '../../components/ui/status-badge';
import { TableContainer } from '../../components/ui/table-container';
import { AssemblyRow } from './assembly-row';
import { BomAssemblyDrawer, type BomDrawerKind } from './bom-assembly-drawer';
import { LandedCostLcDrawer, type ImportDrawerKind } from './landed-cost-lc-drawer';
import { LandedCostsTable } from './landed-costs-table';
import type { ManufacturingOverviewDto } from './manufacturing.api';
import { useManufacturingMutations, useManufacturingOverview } from './manufacturing.queries';
import { ShipmentDocuments } from './shipment-documents';

type LcRow = ManufacturingOverviewDto['lettersOfCredit'][number];

export function ManufacturingPage() {
  return <ShipmentDocuments><ManufacturingOverview /></ShipmentDocuments>;
}

function ManufacturingOverview() {
  const { t } = useTranslation(['manufacturing', 'common']);
  const [bomKind, setBomKind] = useState<BomDrawerKind | null>(null);
  const [importKind, setImportKind] = useState<ImportDrawerKind | null>(null);
  const [settlingLc, setSettlingLc] = useState<LcRow | null>(null);
  const [settledDate, setSettledDate] = useState('');
  const [settlementRate, setSettlementRate] = useState('');
  const query = useManufacturingOverview();
  const { settleLc } = useManufacturingMutations();

  if (query.isPending && !query.data) {
    return <PageSkeleton variant="table" label={t('page.loading')} />;
  }

  if (query.isError || !query.data) {
    return <QueryErrorState title={t('page.loadFailed')} error={query.error} onRetry={() => void query.refetch()} />;
  }

  const data = query.data;
  const cost = (amount: number, currency = data.baseCurrency) => data.hideCostAndMargin
    ? t('bom.hidden')
    : formatDisplayCurrency(amount, currency, CURRENCY_BY_CODE.get(currency)?.minorDigits ?? 2);

  function openSettleLc(lc: LcRow) {
    setSettlingLc(lc);
    setSettledDate(data.today);
    setSettlementRate(String(lc.exchangeRate));
  }

  async function submitSettleLc(e: FormEvent) {
    e.preventDefault();

    if (!settlingLc) {
      return;
    }

    try {
      const res = await settleLc.mutateAsync({
        id: settlingLc.id,
        body: { settledDate: settledDate || data.today, settlementRate: settlementRate.trim() },
      });

      toast.success(t('page.toast.lcSettled', { lcNumber: res.lc.lcNumber }));
      setSettlingLc(null);
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title={t('page.title')}
        subtitle={t('page.subtitle')}
        badge={<Badge color="emerald"><Factory className="size-3" /> {t('page.badge', { recipes: t('page.recipes', { count: data.summary.bomCount }), builds: t('page.builds', { count: data.summary.assemblyJobCount }) })}</Badge>}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setBomKind('bom')}><Plus className="size-3.5" /> {t('page.actions.newRecipe')}</Button>
            <Button size="sm" variant="outline" onClick={() => setBomKind('assembly')}><Factory className="size-3.5" /> {t('page.actions.runAssembly')}</Button>
            <Button size="sm" variant="outline" onClick={() => setImportKind('landed')}><Ship className="size-3.5" /> {t('page.actions.addImportCost')}</Button>
            <Button size="sm" variant="primary" onClick={() => setImportKind('lc')}><Plus className="size-3.5" /> {t('page.actions.openLc')}</Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: t('page.kpi.recipes'), value: data.summary.bomCount },
          { label: t('page.kpi.runs'), value: data.summary.assemblyJobCount },
          { label: t('page.kpi.landed'), value: cost(data.summary.totalLandedCharges) },
          { label: t('page.kpi.exposure'), value: cost(data.summary.openLcExposureBase) },
        ].map((card) => (
          <div key={card.label} className="ui-card p-3.5">
            <div className="text-xs text-[var(--ui-fg-muted)]">{card.label}</div>
            <div className="mt-1 font-mono-num text-lg font-medium text-[var(--ui-fg-base)]">{card.value}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <div className="space-y-2">
          <h3 className="text-sm font-medium text-[var(--ui-fg-base)]">{t('page.assembly.heading')}</h3>
          <TableContainer>
            <table className="min-w-full text-start">
              <thead>
                <tr>
                  <th className="px-3.5 py-2.5 text-start">{t('page.assembly.columns.job')}</th>
                  <th className="px-3.5 py-2.5 text-start">{t('page.assembly.columns.finishedSku')}</th>
                  <th className="px-3.5 py-2.5 text-end">{t('page.assembly.columns.qty')}</th>
                  <th className="px-3.5 py-2.5 text-end">{t('page.assembly.columns.unitCost')}</th>
                </tr>
              </thead>
              <tbody>
                {data.assemblyJobs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3.5 py-6 text-center text-[var(--ui-fg-muted)]">{t('page.assembly.empty')}</td>
                  </tr>
                ) : (
                  data.assemblyJobs.map(job => <AssemblyRow key={job.id} job={job} unitCost={cost(job.unitCost)} />)
                )}
              </tbody>
            </table>
          </TableContainer>
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-medium text-[var(--ui-fg-base)]">{t('page.lc.heading')}</h3>
          <TableContainer>
            <table className="min-w-full text-start">
              <thead>
                <tr>
                  <th className="px-3.5 py-2.5 text-start">{t('page.lc.columns.lcNumber')}</th>
                  <th className="px-3.5 py-2.5 text-start">{t('common:fields.supplier')}</th>
                  <th className="px-3.5 py-2.5 text-end">{t('page.lc.columns.baseAmount')}</th>
                  <th className="px-3.5 py-2.5 text-start">{t('common:fields.status')}</th>
                  <th className="ui-actions px-3.5 py-2.5 text-end" aria-label={t('common:fields.actions')} />
                </tr>
              </thead>
              <tbody>
                {data.lettersOfCredit.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3.5 py-6 text-center text-[var(--ui-fg-muted)]">{t('page.lc.empty')}</td>
                  </tr>
                ) : (
                  data.lettersOfCredit.map((lc) => {
                    const items: ActionMenuItem[] = [];

                    if (lc.status !== 'settled' && lc.status !== 'cancelled') {
                      items.push({ label: t('page.lc.settle'), icon: <CheckCircle2 />, onClick: () => openSettleLc(lc) });
                    }

                    return (
                      <tr key={lc.id}>
                        <td className="px-3.5 py-2 font-mono-num font-medium text-[var(--ui-fg-base)]">
                          <div>{lc.lcNumber}</div>
                          {lc.shipmentRef && <div className="text-xs font-normal text-[var(--ui-fg-muted)]">{lc.shipmentRef}</div>}
                        </td>
                        <td className="px-3.5 py-2 text-[var(--ui-fg-base)]">{lc.supplierName}</td>
                        <td className="px-3.5 py-2 text-end font-mono-num text-[var(--ui-fg-base)]">
                          <div>{cost(lc.foreignAmount, lc.currencyCode)}</div>
                          <div className="text-xs text-[var(--ui-fg-muted)]">{cost(lc.baseAmount)}</div>
                        </td>
                        <td className="px-3.5 py-2"><StatusBadge status={lc.status} /></td>
                        <td className="px-3.5 py-2 text-end">
                          <ActionMenu variant="icon" ariaLabel={`${t('common:fields.actions')} ${lc.lcNumber}`} items={items} />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </TableContainer>
        </div>
      </div>

      <LandedCostsTable rows={data.landedCosts} cost={cost} />

      <BomAssemblyDrawer kind={bomKind} data={data} onClose={() => setBomKind(null)} />
      <LandedCostLcDrawer kind={importKind} data={data} onClose={() => setImportKind(null)} />
      <SheetDialog
        isOpen={Boolean(settlingLc)}
        onClose={() => setSettlingLc(null)}
        title={settlingLc ? t('page.lc.settleTitle', { number: settlingLc.lcNumber }) : t('page.lc.settle')}
        subtitle={t('page.lc.settleEffect')}
        size="md"
      >
        <form className="space-y-4" onSubmit={(e) => void submitSettleLc(e)}>
          <div className="grid grid-cols-2 gap-3">
            <Input type="date" label={t('page.lc.settleDate')} value={settledDate} onChange={(e) => setSettledDate(e.target.value)} required />
            <Input label={t('page.lc.settleRate', { from: settlingLc?.currencyCode, to: data.baseCurrency })} value={settlementRate} onChange={(e) => setSettlementRate(e.target.value)} isMono required />
          </div>
          {settlingLc && (
            <p className="rounded-md bg-[var(--ui-bg-subtle)] px-3 py-2 font-mono-num text-xs text-[var(--ui-fg-subtle)]">
              {t('page.lc.values', { amount: cost(settlingLc.foreignAmount, settlingLc.currencyCode), base: cost(settlingLc.baseAmount) })}
            </p>
          )}
          <div className="flex justify-end gap-2 border-t border-[var(--ui-border-base)] pt-3">
            <Button type="button" variant="outline" onClick={() => setSettlingLc(null)}>{t('common:actions.cancel')}</Button>
            <Button type="submit" variant="primary" disabled={settleLc.isPending}>{t('page.lc.settle')}</Button>
          </div>
        </form>
      </SheetDialog>
    </div>
  );
}
