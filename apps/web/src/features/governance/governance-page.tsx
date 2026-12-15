import { useState } from 'react';
import { CheckSquare, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { NavigateFn } from '../../app/nav-items';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { ApprovalsPanel } from './approvals-panel';
import { GovernanceTaskForm, GovernanceTasksTable } from './governance-tasks-table';
import { useTasksWorkspace } from './governance.queries';

type TaskTab = 'tasks' | 'approvals';

const TAB_CLASSES =
  'inline-flex shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full border border-transparent px-2.5 py-1 text-sm font-medium outline-none transition-colors hover:text-ui-fg-base focus-visible:shadow-borders-focus';

export interface GovernancePageProps {
  onNavigate?: NavigateFn;
}

export function GovernancePage({ onNavigate }: GovernancePageProps) {
  const { t } = useTranslation('governance');
  const [subTab, setSubTab] = useState<TaskTab>('tasks');
  const query = useTasksWorkspace();

  if (query.isPending && !query.data) {
    return <PageSkeleton variant="table" label={t('loading')} />;
  }

  if (query.isError || !query.data) {
    return <QueryErrorState title={t('loadFailed')} error={query.error} onRetry={() => void query.refetch()} />;
  }

  const data = query.data;
  const openCount = data.tasks.filter((tk) => tk.status !== 'done').length;
  const pendingApprovals = data.approvals.filter((a) => a.status === 'pending').length;
  const tabs: Array<{ key: TaskTab; label: string }> = [
    { key: 'tasks', label: t('tabs.tasks', { count: data.tasks.length }) },
    { key: 'approvals', label: t('tabs.approvals', { count: pendingApprovals }) },
  ];

  return (
    <div className="space-y-3">
      <Container>
        <ContainerHeader
          level="h1"
          title={t('title')}
          subtitle={t('subtitle')}
          badge={(
            <Badge color="emerald">
              <CheckSquare className="size-3.5" /> {t('openTasks', { count: openCount })}
            </Badge>
          )}
          actions={onNavigate && (
            <Button size="sm" variant="outline" onClick={() => onNavigate('settings', { settingsTab: 'users-roles' })}>
              <ShieldCheck className="size-4" />
              <span>{t('manageUsers')}</span>
            </Button>
          )}
        />
        <ContainerSection>
          <div role="tablist" className="flex items-center gap-1 overflow-x-auto py-0.5">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={subTab === tab.key}
                onClick={() => setSubTab(tab.key)}
                className={cn(TAB_CLASSES, subTab === tab.key ? 'bg-ui-bg-base text-ui-fg-base shadow-elevation-card-rest' : 'text-ui-fg-subtle')}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </ContainerSection>
        {subTab === 'approvals' ? (
          <ApprovalsPanel approvals={data.approvals} />
        ) : (
          <>
            <GovernanceTaskForm data={data} />
            <GovernanceTasksTable tasks={data.tasks} />
          </>
        )}
      </Container>
    </div>
  );
}
