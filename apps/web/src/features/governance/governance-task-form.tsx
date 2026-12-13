import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { Button } from '../../components/ui/button';
import { ContainerSection } from '../../components/ui/container';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import type { TasksWorkspaceDto } from './governance.api';
import { useGovernanceMutations } from './governance.queries';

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
