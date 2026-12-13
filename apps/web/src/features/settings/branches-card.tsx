import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { Table, TableActionsHeaderCell, TableBody, TableEmptyRow, TableHead, TableHeaderCell } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { BranchAddForm } from './branch-add-form';
import { BranchRow, BRANCH_COLUMN_COUNT } from './branch-row';
import { useBranchesQuery, useUpdateBranchMutation, type BranchUpdateInput } from './branches.api';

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
