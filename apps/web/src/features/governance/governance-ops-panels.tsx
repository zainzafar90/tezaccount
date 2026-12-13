import { useState, type FormEvent } from 'react';
import { CheckCircle2, CheckSquare, Play, Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { ActionMenu, type ActionMenuItem } from '../../components/ui/action-menu';
import { Button } from '../../components/ui/button';
import { DateText } from '../../components/ui/date-text';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import { StatusBadge } from '../../components/ui/status-badge';
import { TableContainer } from '../../components/ui/table-container';
import { useSessionQuery } from '../auth/auth.queries';
import { ApprovalsPanel } from './approvals-panel';
import type { GovernanceTaskDto, TasksWorkspaceDto } from './governance.api';
import { useGovernanceMutations } from './governance.queries';

export interface GovernanceOpsPanelsProps {
  subTab: 'tasks' | 'approvals';
  data: TasksWorkspaceDto;
}

const STATUS_LABEL_KEY: Record<GovernanceTaskDto['status'], ParseKeys<'governance'>> = {
  open: 'tasks.status.open',
  in_progress: 'tasks.status.inProgress',
  done: 'tasks.status.done',
};

export function GovernanceOpsPanels({ subTab, data }: GovernanceOpsPanelsProps) {
  const { t } = useTranslation(['governance', 'common']);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [dueDate, setDueDate] = useState(data.today);
  const { createTask, updateTask, deleteTask } = useGovernanceMutations();
  const session = useSessionQuery();
  const canDelete = session.data?.actorRole === 'owner' || session.data?.actorRole === 'manager';

  async function handleAddTask(e: FormEvent) {
    e.preventDefault();

    try {
      await createTask.mutateAsync({
        title: title.trim(),
        description: description.trim() || undefined,
        assigneeId: assigneeId || undefined,
        dueDate: dueDate || undefined,
      });
      toast.success(t('tasks.toast.added'));
      setTitle('');
      setDescription('');
      setAssigneeId('');
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  async function handleStatusChange(taskId: string, status: GovernanceTaskDto['status']) {
    try {
      await updateTask.mutateAsync({ taskId, payload: { status } });
      toast.success(t('tasks.toast.statusChanged', { status: t(STATUS_LABEL_KEY[status]) }));
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  async function handleDelete(taskId: string) {
    try {
      await deleteTask.mutateAsync(taskId);
      toast.success(t('tasks.toast.removed'));
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  if (subTab === 'approvals') {
    return <ApprovalsPanel approvals={data.approvals} />;
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => void handleAddTask(e)}
        className="ui-card grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-12"
      >
        <div className="lg:col-span-4">
          <Input id="task-title" label={t('tasks.form.title')} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('tasks.form.titlePlaceholder')} required />
        </div>
        <div className="lg:col-span-3">
          <Input id="task-desc" label={t('tasks.form.notes')} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t('tasks.form.notesPlaceholder')} />
        </div>
        <div className="lg:col-span-2">
          <Select
            label={t('tasks.form.assignTo')}
            value={assigneeId}
            options={[{ value: '', label: t('tasks.form.unassigned') }, ...data.members.map((m) => ({ value: m.userId, label: m.name, description: m.roleName }))]}
            onChange={setAssigneeId}
          />
        </div>
        <div className="lg:col-span-2">
          <Input id="task-due" type="date" label={t('common:fields.dueDate')} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </div>
        <div className="flex items-end lg:col-span-1">
          <Button type="submit" size="sm" variant="primary" className="w-full" disabled={createTask.isPending}>
            <Plus className="size-3.5" />
            <span>{t('common:actions.add')}</span>
          </Button>
        </div>
      </form>

      <TableContainer>
        <table className="w-full min-w-[640px] table-fixed text-start">
          <colgroup>
            <col style={{ width: '38%' }} />
            <col style={{ width: '20%' }} />
            <col style={{ width: '15%' }} />
            <col style={{ width: '16%' }} />
            <col style={{ width: 64 }} />
          </colgroup>
          <thead>
            <tr>
              <th className="px-3.5 py-2.5 text-start">{t('tasks.columns.task')}</th>
              <th className="px-3.5 py-2.5 text-start">{t('tasks.columns.assignedTo')}</th>
              <th className="px-3.5 py-2.5 text-start">{t('common:fields.dueDate')}</th>
              <th className="px-3.5 py-2.5 text-start">{t('common:fields.status')}</th>
              <th className="ui-actions px-3.5 py-2.5 text-end" aria-label={t('common:fields.actions')} />
            </tr>
          </thead>
          <tbody>
            {data.tasks.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-[var(--ui-fg-muted)]">
                  <CheckSquare className="mx-auto mb-1 size-5 opacity-40" />
                  {t('tasks.empty')}
                </td>
              </tr>
            ) : (
              data.tasks.map((tk) => {
                const items: ActionMenuItem[] = [];

                if (tk.status === 'open') {
                  items.push({ label: t('tasks.start'), icon: <Play />, onClick: () => void handleStatusChange(tk.id, 'in_progress') });
                }

                if (tk.status !== 'done') {
                  items.push({ label: t('tasks.markDone'), icon: <CheckCircle2 />, onClick: () => void handleStatusChange(tk.id, 'done') });
                }

                if (canDelete) {
                  items.push({
                    label: t('tasks.deleteAria', { title: tk.title }),
                    icon: <Trash2 />,
                    danger: true,
                    separatorBefore: items.length > 0,
                    onClick: () => void handleDelete(tk.id),
                  });
                }

                return (
                  <tr key={tk.id}>
                    <td className="px-3.5 py-2">
                      <p className="truncate font-medium text-[var(--ui-fg-base)]" title={tk.title}>{tk.title}</p>
                      {tk.description && <p className="truncate text-xs text-[var(--ui-fg-muted)]" title={tk.description}>{tk.description}</p>}
                    </td>
                    <td className="truncate px-3.5 py-2 text-[var(--ui-fg-subtle)]">{tk.assigneeName}</td>
                    <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-[var(--ui-fg-muted)]">
                      {tk.dueDate ? <DateText value={tk.dueDate} /> : '—'}
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2"><StatusBadge status={tk.status} /></td>
                    <td className="whitespace-nowrap px-3.5 py-2 text-end">
                      <ActionMenu variant="icon" ariaLabel={`${t('common:fields.actions')} ${tk.title}`} items={items} />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </TableContainer>
    </div>
  );
}
