import { useState } from 'react';
import { FolderKanban, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader } from '../../components/ui/container';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { BudgetVariancePanel } from './budget-variance-panel';
import { ProjectBudgetDrawer, type ProjectBudgetDrawerKind } from './project-budget-drawer';
import { ProjectProfitabilityPanel } from './project-profitability-panel';
import { useProjectsBudgetsOverview } from './projects-budgets.queries';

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
              <Button size="sm" variant="outline" onClick={() => setDrawerKind('project')}>
                <Plus className="size-4" /> {t('newProject')}
              </Button>
              <Button size="sm" onClick={() => setDrawerKind('budget')}>
                <Plus className="size-4" /> {t('newBudget')}
              </Button>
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
