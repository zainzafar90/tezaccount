import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { Table, TableActionsHeaderCell, TableBody, TableEmptyRow, TableHead, TableHeaderCell } from '../../components/ui/table';
import { Input } from '../../components/ui/input';
import { TableContainer } from '../../components/ui/table-container';
import { BranchRow, BRANCH_COLUMN_COUNT } from './branch-row';
import { useBranchesQuery, useCreateBranchMutation, useUpdateBranchMutation, type BranchUpdateInput } from './settings.api';

const EMPTY_BRANCH = { code: '', name: '', phone: '', address: '', isDefault: false };

function BranchAddForm() {
  const { t } = useTranslation(['settings', 'common']);
  const createMut = useCreateBranchMutation();
  const [form, setForm] = useState(EMPTY_BRANCH);

  function bind(key: 'code' | 'name' | 'phone' | 'address') {
    return { value: form[key], onChange: (e: ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value }) };
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    try {
      await createMut.mutateAsync({
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
        isDefault: form.isDefault,
      });
      toast.success(t('branches.addedWithStock', { name: form.name.trim() }));
      setForm(EMPTY_BRANCH);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="grid grid-cols-1 gap-3 sm:grid-cols-6">
      <div className="sm:col-span-2">
        <Input label={t('common:fields.code')} {...bind('code')} placeholder="HRL" required />
      </div>
      <div className="sm:col-span-4">
        <Input label={t('branches.name')} {...bind('name')} placeholder={t('branches.namePlaceholder')} required />
      </div>
      <div className="sm:col-span-2">
        <Input label={t('branches.phone')} {...bind('phone')} />
      </div>
      <div className="sm:col-span-4">
        <Input label={t('branches.address')} {...bind('address')} />
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-6">
        <label className="flex cursor-pointer items-center gap-2 text-sm text-ui-fg-base">
          <input type="checkbox" checked={form.isDefault} onChange={(e) => setForm({ ...form, isDefault: e.target.checked })} className="size-4 accent-emerald-600" />
          <span>{t('business.default')}</span>
        </label>
        <Button type="submit" size="sm" disabled={createMut.isPending}>
          <Plus className="size-3.5" /> {t('branches.add')}
        </Button>
        <span className="text-sm text-ui-fg-subtle">{t('branches.stockNote')}</span>
      </div>
    </form>
  );
}

export function BranchesCard() {
  const { t } = useTranslation(['settings', 'common']);
  const query = useBranchesQuery();
  const updateMut = useUpdateBranchMutation();
  const branches = query.data?.branches ?? [];

  async function handleUpdate(id: string, payload: BranchUpdateInput): Promise<boolean> {
    try {
      await updateMut.mutateAsync({ id, payload });
      toast.success(t('branches.updated'));

      return true;
    } catch (err) {
      toast.error(apiErrorMessage(err));

      return false;
    }
  }

  return (
    <Container>
      <ContainerHeader title={t('branches.title', { count: branches.length })} subtitle={t('branches.hint')} />
      <ContainerSection>
        <BranchAddForm />
      </ContainerSection>
      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="w-28">{t('common:fields.code')}</TableHeaderCell>
              <TableHeaderCell className="min-w-48">{t('branches.name')}</TableHeaderCell>
              <TableHeaderCell className="min-w-36">{t('branches.phone')}</TableHeaderCell>
              <TableHeaderCell className="min-w-48">{t('branches.address')}</TableHeaderCell>
              <TableHeaderCell className="w-32">{t('common:fields.status')}</TableHeaderCell>
              <TableActionsHeaderCell />
            </tr>
          </TableHead>
          <TableBody>
            {branches.length === 0 && <TableEmptyRow colSpan={BRANCH_COLUMN_COUNT}>{t('branches.empty')}</TableEmptyRow>}
            {branches.map((br) => (
              <BranchRow key={br.id} branch={br} isBusy={updateMut.isPending} onUpdate={(payload) => handleUpdate(br.id, payload)} />
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Container>
  );
}
