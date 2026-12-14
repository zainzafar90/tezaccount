import { useState, type FormEvent } from 'react';
import { CheckCheck, Play, Plus, Trash2 } from 'lucide-react';
import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { StatusDot } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { ContainerSection } from '../../components/ui/container';
import { DateText } from '../../components/ui/date-text';
import { Input } from '../../components/ui/input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { Select } from '../../components/ui/select';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { useSessionQuery } from '../auth/auth.queries';
import type { GovernanceTaskDto, TasksWorkspaceDto } from './governance.api';
import { useGovernanceMutations } from './governance.queries';

const PAGE_SIZE = 25;

const STATUS_BADGE: Record<GovernanceTaskDto['status'], { labelKey: ParseKeys<'governance'>; color: 'amber' | 'sky' | 'emerald' }> = {
  open: { labelKey: 'tasks.status.open', color: 'amber' },
  in_progress: { labelKey: 'tasks.status.inProgress', color: 'sky' },
  done: { labelKey: 'tasks.status.done', color: 'emerald' },
};

export interface GovernanceTaskFormProps {
  data: TasksWorkspaceDto;
}

export function GovernanceTaskForm({ data }: GovernanceTaskFormProps) {
  const { t } = useTranslation(['governance', 'common']);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [dueDate, setDueDate] = useState(data.today);
  const { createTask } = useGovernanceMutations();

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

  return (
    <ContainerSection>
      <form onSubmit={(e) => void handleAddTask(e)} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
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
          <Button type="submit" size="sm" className="w-full" disabled={createTask.isPending}>
            <Plus className="size-4" />
            <span>{t('common:actions.add')}</span>
          </Button>
        </div>
      </form>
    </ContainerSection>
  );
}

export function GovernanceTasksTable({ tasks }: { tasks: GovernanceTaskDto[] }) {
  const { t } = useTranslation(['governance', 'common']);
  const [page, setPage] = useState(0);
  const { updateTask, deleteTask } = useGovernanceMutations();
  const session = useSessionQuery();
  const canDelete = session.data?.actorRole === 'owner' || session.data?.actorRole === 'manager';
  const pageCount = Math.max(1, Math.ceil(tasks.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = tasks.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  async function handleStatusChange(taskId: string, status: GovernanceTaskDto['status']) {
    try {
      await updateTask.mutateAsync({ taskId, payload: { status } });
      toast.success(t('tasks.toast.statusChanged', { status: t(STATUS_BADGE[status].labelKey) }));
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

  return (
    <>
      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="min-w-56">{t('tasks.columns.task')}</TableHeaderCell>
              <TableHeaderCell className="w-48 min-w-40">{t('tasks.columns.assignedTo')}</TableHeaderCell>
              <TableHeaderCell className="w-36">{t('common:fields.dueDate')}</TableHeaderCell>
              <TableHeaderCell className="w-36">{t('common:fields.status')}</TableHeaderCell>
              <TableActionsHeaderCell />
            </tr>
          </TableHead>
          <TableBody>
            {pageRows.length === 0 && <TableEmptyRow colSpan={5}>{t('tasks.empty')}</TableEmptyRow>}
            {pageRows.map((tk) => {
              const badge = STATUS_BADGE[tk.status] ?? STATUS_BADGE.open;

              return (
                <TableRow key={tk.id}>
                  <TableCell className="max-w-96">
                    <p className="truncate font-medium text-ui-fg-base" title={tk.title}>{tk.title}</p>
                    {tk.description && <p className="truncate text-xs text-ui-fg-muted" title={tk.description}>{tk.description}</p>}
                  </TableCell>
                  <TableCell className="max-w-48 truncate" title={tk.assigneeName}>{tk.assigneeName}</TableCell>
                  <TableCell className="font-mono-num">{tk.dueDate ? <DateText value={tk.dueDate} /> : '—'}</TableCell>
                  <TableCell><StatusDot color={badge.color}>{t(badge.labelKey)}</StatusDot></TableCell>
                  <TableActionsCell>
                    <RowActionMenu
                      groups={[
                        [
                          tk.status === 'open' && { label: t('tasks.start'), icon: <Play />, onClick: () => void handleStatusChange(tk.id, 'in_progress') },
                          tk.status !== 'done' && { label: t('tasks.markDone'), icon: <CheckCheck />, onClick: () => void handleStatusChange(tk.id, 'done') },
                        ],
                        [canDelete && { label: t('tasks.delete'), icon: <Trash2 />, danger: true, onClick: () => void handleDelete(tk.id) }],
                      ]}
                    />
                  </TableActionsCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
      <PaginationBar flush page={safePage} pageSize={PAGE_SIZE} total={tasks.length} onPageChange={setPage} />
    </>
  );
}
