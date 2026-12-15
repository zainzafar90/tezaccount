import { Fragment, useState } from 'react';
import { FolderKanban, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatCurrency } from '../../app/format-currency';
import { Badge, StatusDot } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { DateText } from '../../components/ui/date-text';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { Table, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { ProjectBudgetDrawer, type ProjectBudgetDrawerKind } from './project-budget-drawer';
import { useProjectsBudgetsOverview, type ProjectsBudgetsOverviewDto } from './projects-budgets.queries';

const PAGE_SIZE = 25;
const MONEY = 'w-40 min-w-40';

export function ProjectsBudgetsPage() {
  const { t } = useTranslation('projects');
  const [drawerKind, setDrawerKind] = useState<ProjectBudgetDrawerKind | null>(null);
  const query = useProjectsBudgetsOverview();

  if (query.isPending && !query.data) {
    return <PageSkeleton variant="table" label={t('loading')} />;
  }

  if (query.isError || !query.data) {
    return <QueryErrorState title={t('loadFailed')} error={query.error} onRetry={() => void query.refetch()} />;
  }

  const data = query.data;

  return (
    <div className="space-y-3">
      <Container>
        <ContainerHeader
          level="h1"
          title={t('title')}
          subtitle={t('subtitle', { fiscalYear: data.currentFiscalYear })}
          badge={
            <Badge color="emerald">
              <FolderKanban className="size-3.5" /> {t('counts.projects', { count: data.projects.length })} · {t('counts.budgets', { count: data.budgets.length })}
            </Badge>
          }
          actions={
            <>
              <Button size="sm" variant="outline" onClick={() => setDrawerKind('project')}><Plus className="size-4" /> {t('newProject')}</Button>
              <Button size="sm" onClick={() => setDrawerKind('budget')}><Plus className="size-4" /> {t('newBudget')}</Button>
            </>
          }
        />
      </Container>

      <ProjectProfitabilityPanel projects={data.projects} />
      <BudgetVariancePanel budgets={data.budgets} />

      <ProjectBudgetDrawer kind={drawerKind} data={data} onClose={() => setDrawerKind(null)} />
    </div>
  );
}

function ProjectProfitabilityPanel({ projects }: { projects: ProjectsBudgetsOverviewDto['projects'] }) {
  const { t } = useTranslation('projects');
  const [page, setPage] = useState(0);
  const safePage = Math.min(page, Math.max(1, Math.ceil(projects.length / PAGE_SIZE)) - 1);

  return (
    <Container>
      <ContainerHeader title={t('profitability.title')} />
      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="min-w-56">{t('profitability.project')}</TableHeaderCell>
              <TableHeaderCell align="end" className={MONEY}>{t('budget')}</TableHeaderCell>
              <TableHeaderCell align="end" className={MONEY}>{t('profitability.revenue')}</TableHeaderCell>
              <TableHeaderCell align="end" className={MONEY}>{t('profitability.expenses')}</TableHeaderCell>
              <TableHeaderCell align="end" className={MONEY}>{t('profitability.netPnl')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-28 min-w-28">{t('profitability.usedPct')}</TableHeaderCell>
            </tr>
          </TableHead>
          <TableBody>
            {projects.length === 0 && <TableEmptyRow colSpan={6}>{t('profitability.empty')}</TableEmptyRow>}
            {projects.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE).map((project) => (
              <TableRow key={project.id}>
                <TableCell className="min-w-56">
                  <div className="w-0 min-w-full">
                    <div className="truncate font-medium text-ui-fg-base" title={project.name}>{project.name}</div>
                    <div className="truncate font-mono-num text-xs text-ui-fg-muted">{project.code}</div>
                  </div>
                </TableCell>
                <TableCell isNumeric>{formatCurrency(project.budget)}</TableCell>
                <TableCell isNumeric>{formatCurrency(project.revenue)}</TableCell>
                <TableCell isNumeric>{formatCurrency(project.costOfSales + project.operatingExpenses)}</TableCell>
                <TableCell isNumeric className="font-medium text-ui-fg-base">{formatCurrency(project.netProfit)}</TableCell>
                <TableCell isNumeric>{project.budgetUsedPct.toFixed(1)}%</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <PaginationBar flush page={safePage} pageSize={PAGE_SIZE} total={projects.length} onPageChange={setPage} />
    </Container>
  );
}

function BudgetVariancePanel({ budgets }: { budgets: ProjectsBudgetsOverviewDto['budgets'] }) {
  const { t } = useTranslation(['projects', 'common']);

  return (
    <Container>
      <ContainerHeader title={t('variance.title')} />
      {budgets.length === 0 && (
        <ContainerSection className="py-10 text-center text-sm text-ui-fg-muted">{t('variance.empty')}</ContainerSection>
      )}
      {budgets.map((budget) => (
        <Fragment key={budget.id}>
          <ContainerSection className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
            <h3 className="text-sm font-medium text-ui-fg-base">{budget.name} ({budget.fiscalYear})</h3>
            <span className="font-mono-num text-sm text-ui-fg-muted">
              <DateText value={budget.startDate} /> → <DateText value={budget.endDate} />
            </span>
          </ContainerSection>
          <TableContainer flush>
            <Table>
              <TableHead>
                <tr>
                  <TableHeaderCell className="min-w-64">{t('common:fields.account')}</TableHeaderCell>
                  <TableHeaderCell align="end" className={MONEY}>{t('budget')}</TableHeaderCell>
                  <TableHeaderCell align="end" className={MONEY}>{t('variance.actual')}</TableHeaderCell>
                  <TableHeaderCell align="end" className={MONEY}>{t('variance.variance')}</TableHeaderCell>
                  <TableHeaderCell className="w-36 min-w-36">{t('common:fields.status')}</TableHeaderCell>
                </tr>
              </TableHead>
              <TableBody>
                {budget.rows.map((row) => (
                  <TableRow key={row.accountCode}>
                    <TableCell className="min-w-64">
                      <div className="w-0 min-w-full truncate" title={`${row.accountCode} · ${row.accountName}`}>
                        <span className="font-mono-num text-ui-fg-muted">{row.accountCode}</span>
                        <span className="ms-2 text-ui-fg-base">{row.accountName}</span>
                      </div>
                    </TableCell>
                    <TableCell isNumeric>{formatCurrency(row.budget)}</TableCell>
                    <TableCell isNumeric>{formatCurrency(row.actual)}</TableCell>
                    <TableCell isNumeric className="font-medium text-ui-fg-base">{formatCurrency(row.variance)}</TableCell>
                    <TableCell>
                      <StatusDot color={row.favorable ? 'emerald' : 'rose'}>
                        {row.favorable ? t('variance.favorable') : t('variance.overShort')}
                      </StatusDot>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Fragment>
      ))}
    </Container>
  );
}
