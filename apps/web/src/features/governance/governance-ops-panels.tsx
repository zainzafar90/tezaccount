import { ApprovalsPanel } from './approvals-panel';
import type { TasksWorkspaceDto } from './governance.api';
import { GovernanceTaskForm } from './governance-task-form';
import { GovernanceTasksTable } from './governance-tasks-table';

export interface GovernanceOpsPanelsProps {
  subTab: 'tasks' | 'approvals';
  data: TasksWorkspaceDto;
}

export function GovernanceOpsPanels({ subTab, data }: GovernanceOpsPanelsProps) {
  if (subTab === 'approvals') {
    return <ApprovalsPanel approvals={data.approvals} />;
  }

  return (
    <>
      <GovernanceTaskForm data={data} />
      <GovernanceTasksTable tasks={data.tasks} />
    </>
  );
}
