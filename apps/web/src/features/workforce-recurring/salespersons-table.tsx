import { useState, type FormEvent } from 'react';
import { Archive, ArchiveRestore, Pencil } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { PaginationBar } from '../../components/ui/pagination-bar';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { WorkforceOverviewDto } from './workforce-recurring.api';
import { useWorkforceRecurringMutations } from './workforce-recurring.queries';
import { apiErrorMessage } from '../../app/api-error-message';

type EmployeeDto = WorkforceOverviewDto['employees'][number];

const PAGE_SIZE = 25;

export interface SalespersonsTableProps {
  employees: EmployeeDto[];
}

export function SalespersonsTable({ employees }: SalespersonsTableProps) {
  const { t } = useTranslation(['workforce', 'common']);
  const { updateEmployee } = useWorkforceRecurringMutations();
  const [editing, setEditing] = useState<EmployeeDto | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [commissionPct, setCommissionPct] = useState('0');
  const [page, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(employees.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = employees.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  function openEdit(emp: EmployeeDto) {
    setEditing(emp);
    setName(emp.name);
    setPhone(emp.phone ?? '');
    setCommissionPct(String(emp.commissionRatePct));
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();

    if (!editing) {
      return;
    }

    try {
      await updateEmployee.mutateAsync({
        id: editing.id,
        body: {
          name: name.trim(),
          phone: phone.trim() || null,
          commissionRatePct: Number(commissionPct) || 0,
        },
      });
      toast.success(t('salespersons.toast.updated', { name }));
      setEditing(null);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  async function handleToggle(emp: EmployeeDto) {
    const next = emp.status === 'active' ? 'inactive' : 'active';

    try {
      await updateEmployee.mutateAsync({ id: emp.id, body: { status: next } });
      toast.success(next === 'active' ? t('salespersons.toast.activated', { name: emp.name }) : t('salespersons.toast.archived', { name: emp.name }));
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  return (
    <>
      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="w-28">{t('common:fields.code')}</TableHeaderCell>
              <TableHeaderCell className="min-w-48">{t('common:fields.name')}</TableHeaderCell>
              <TableHeaderCell className="w-40 min-w-36">{t('common:fields.phone')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-32">{t('salespersons.commissionPct')}</TableHeaderCell>
              <TableHeaderCell className="w-32">{t('common:fields.status')}</TableHeaderCell>
              <TableActionsHeaderCell />
            </tr>
          </TableHead>
          <TableBody>
            {pageRows.length === 0 && <TableEmptyRow colSpan={6}>{t('salespersons.empty')}</TableEmptyRow>}
            {pageRows.map((emp) => (
              <TableRow key={emp.id}>
                <TableCell className="font-mono-num">{emp.code}</TableCell>
                <TableCell className="max-w-64 truncate font-medium text-ui-fg-base" title={emp.name}>{emp.name}</TableCell>
                <TableCell>{emp.phone ?? '—'}</TableCell>
                <TableCell isNumeric>{emp.commissionRatePct}%</TableCell>
                <TableCell><StatusBadge status={emp.status} /></TableCell>
                <TableActionsCell>
                  <RowActionMenu
                    groups={[
                      [{ label: t('common:actions.edit'), icon: <Pencil />, onClick: () => openEdit(emp) }],
                      [{
                        label: emp.status === 'active' ? t('salespersons.archive') : t('salespersons.activate'),
                        icon: emp.status === 'active' ? <Archive /> : <ArchiveRestore />,
                        disabled: updateEmployee.isPending,
                        onClick: () => void handleToggle(emp),
                      }],
                    ]}
                  />
                </TableActionsCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <PaginationBar flush page={safePage} pageSize={PAGE_SIZE} total={employees.length} onPageChange={setPage} />

      <SheetDialog isOpen={editing !== null} onClose={() => setEditing(null)} title={t('salespersons.editTitle')} size="md">
        <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
          <Input label={t('common:fields.name')} value={name} onChange={(e) => setName(e.target.value)} required />
          <Input label={t('common:fields.phone')} value={phone} onChange={(e) => setPhone(e.target.value)} />
          <Input label={t('drawer.commissionRate')} type="number" step="0.1" min="0" max="100" isMono value={commissionPct} onChange={(e) => setCommissionPct(e.target.value)} required />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditing(null)}>{t('common:actions.cancel')}</Button>
            <Button type="submit" disabled={updateEmployee.isPending}>{t('common:actions.saveChanges')}</Button>
          </div>
        </form>
      </SheetDialog>
    </>
  );
}
