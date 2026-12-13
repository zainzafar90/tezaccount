import { useState } from 'react';
import { Factory, Plus, Ship } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { CURRENCY_BY_CODE } from '@tezaccount/shared';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { Table, TableBody, TableEmptyRow, TableHead, TableHeaderCell } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { AssemblyRow } from './assembly-row';
import { BomAssemblyDrawer, type BomDrawerKind } from './bom-assembly-drawer';
import { LandedCostLcDrawer, type ImportDrawerKind } from './landed-cost-lc-drawer';
import { LcRegisterCard, type LcRow } from './lc-register-card';
import { LcSettleDialog } from './lc-settle-dialog';
import { ShipmentDocuments } from './shipment-documents';
import { LandedCostsTable } from './landed-costs-table';
import { useManufacturingOverview } from './manufacturing.queries';

export function ManufacturingPage() {
  return <ShipmentDocuments><ManufacturingOverview /></ShipmentDocuments>;
}

function ManufacturingOverview() {
  const { t } = useTranslation(['manufacturing', 'common']);
  const [bomKind, setBomKind] = useState<BomDrawerKind | null>(null);
  const [importKind, setImportKind] = useState<ImportDrawerKind | null>(null);
  const [settlingLc, setSettlingLc] = useState<LcRow | null>(null);
  const query = useManufacturingOverview();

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
  const kpis = [
    { label: t('page.kpi.recipes'), value: String(data.summary.bomCount) },
    { label: t('page.kpi.runs'), value: String(data.summary.assemblyJobCount) },
    { label: t('page.kpi.landed'), value: cost(data.summary.totalLandedCharges) },
    { label: t('page.kpi.exposure'), value: cost(data.summary.openLcExposureBase) },
  ];
  const badge = t('page.badge', {
    recipes: t('page.recipes', { count: data.summary.bomCount }),
    builds: t('page.builds', { count: data.summary.assemblyJobCount }),
  });

  return (
    <div className="space-y-3">
      <Container>
        <ContainerHeader
          level="h1"
          title={t('page.title')}
          subtitle={t('page.subtitle')}
          badge={<Badge color="emerald"><Factory className="size-3.5" /> {badge}</Badge>}
          actions={(
            <>
              <Button size="sm" variant="outline" onClick={() => setBomKind('bom')}><Plus className="size-4" /> {t('page.actions.newRecipe')}</Button>
              <Button size="sm" variant="outline" onClick={() => setBomKind('assembly')}><Factory className="size-4" /> {t('page.actions.runAssembly')}</Button>
              <Button size="sm" variant="outline" onClick={() => setImportKind('landed')}><Ship className="size-4" /> {t('page.actions.addImportCost')}</Button>
              <Button size="sm" variant="primary" onClick={() => setImportKind('lc')}><Plus className="size-4" /> {t('page.actions.openLc')}</Button>
            </>
          )}
        />
        <ContainerSection className="grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-4">
          {kpis.map((kpi) => (
            <div key={kpi.label} className="min-w-0">
              <p className="text-sm text-ui-fg-subtle">{kpi.label}</p>
              <p className="mt-1 whitespace-nowrap font-mono-num text-lg font-medium text-ui-fg-base sm:text-xl">{kpi.value}</p>
            </div>
          ))}
        </ContainerSection>
      </Container>

      <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-2">
        <Container className="min-w-0">
          <ContainerHeader title={t('page.assembly.heading')} />
          <TableContainer flush>
            <Table>
              <TableHead>
                <tr>
                  <TableHeaderCell className="w-36">{t('page.assembly.columns.job')}</TableHeaderCell>
                  <TableHeaderCell className="min-w-48">{t('page.assembly.columns.finishedSku')}</TableHeaderCell>
                  <TableHeaderCell align="end" className="w-24">{t('page.assembly.columns.qty')}</TableHeaderCell>
                  <TableHeaderCell align="end" className="w-32">{t('page.assembly.columns.unitCost')}</TableHeaderCell>
                </tr>
              </TableHead>
              <TableBody>
                {data.assemblyJobs.length === 0 && <TableEmptyRow colSpan={4}>{t('page.assembly.empty')}</TableEmptyRow>}
                {data.assemblyJobs.map(job => <AssemblyRow key={job.id} job={job} unitCost={cost(job.unitCost)} />)}
              </TableBody>
            </Table>
          </TableContainer>
        </Container>

        <LcRegisterCard rows={data.lettersOfCredit} cost={cost} onSettle={setSettlingLc} />
      </div>

      <LandedCostsTable rows={data.landedCosts} cost={cost} />

      <BomAssemblyDrawer kind={bomKind} data={data} onClose={() => setBomKind(null)} />
      <LandedCostLcDrawer kind={importKind} data={data} onClose={() => setImportKind(null)} />
      <LcSettleDialog lc={settlingLc} today={data.today} baseCurrency={data.baseCurrency} cost={cost} onClose={() => setSettlingLc(null)} />
    </div>
  );
}
