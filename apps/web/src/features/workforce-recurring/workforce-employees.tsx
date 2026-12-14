import { useState, type FormEvent } from 'react';
import { Archive, ArchiveRestore, Pencil } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { Select } from '../../components/ui/select';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { WorkforceOverviewDto } from './workforce-recurring.api';
import { useWorkforceRecurringMutations } from './workforce-recurring.queries';
import { usePagedRows } from './workforce-targets-panel';

type EmployeeDto = WorkforceOverviewDto['employees'][number];

export function SalespersonsTable({ employees }: { employees: EmployeeDto[] }) {
  const { t } = useTranslation(['workforce', 'common']);
  const { updateEmployee } = useWorkforceRecurringMutations();
  const [editing, setEditing] = useState<EmployeeDto | null>(null);
  const [form, setForm] = useState({ name: '', phone: '', commissionPct: '0' });
  const { pageRows, bar } = usePagedRows(employees);
  const { name, phone, commissionPct } = form;

  function openEdit(emp: EmployeeDto) {
    setEditing(emp);
    setForm({ name: emp.name, phone: emp.phone ?? '', commissionPct: String(emp.commissionRatePct) });
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();

    if (!editing) {
      return;
    }

    try {
      const body = { name: name.trim(), phone: phone.trim() || null, commissionRatePct: Number(commissionPct) || 0 };

      await updateEmployee.mutateAsync({ id: editing.id, body });
      toast.success(t('salespersons.toast.updated', { name }));
      setEditing(null);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  async function handleToggle(emp: EmployeeDto) {
    const archiving = emp.status === 'active';

    try {
      await updateEmployee.mutateAsync({ id: emp.id, body: { status: archiving ? 'inactive' : 'active' } });
      toast.success(archiving ? t('salespersons.toast.archived', { name: emp.name }) : t('salespersons.toast.activated', { name: emp.name }));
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
                  <RowActionMenu groups={[
                    [{ label: t('common:actions.edit'), icon: <Pencil />, onClick: () => openEdit(emp) }],
                    [{
                      label: emp.status === 'active' ? t('salespersons.archive') : t('salespersons.activate'),
                      icon: emp.status === 'active' ? <Archive /> : <ArchiveRestore />,
                      disabled: updateEmployee.isPending, onClick: () => void handleToggle(emp),
                    }],
                  ]} />
                </TableActionsCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      {bar}
      <SheetDialog isOpen={editing !== null} onClose={() => setEditing(null)} title={t('salespersons.editTitle')} size="md">
        <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
          <Input label={t('common:fields.name')} value={name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <Input label={t('common:fields.phone')} value={phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <Input label={t('drawer.commissionRate')} type="number" step="0.1" min="0" max="100" isMono value={commissionPct} onChange={(e) => setForm({ ...form, commissionPct: e.target.value })} required />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditing(null)}>{t('common:actions.cancel')}</Button>
            <Button type="submit" disabled={updateEmployee.isPending}>{t('common:actions.saveChanges')}</Button>
          </div>
        </form>
      </SheetDialog>
    </>
  );
}

export type WorkforceDrawerKind = 'employee' | 'target' | 'accrue';

const DRAWER_TITLES = { employee: 'drawer.titles.employee', target: 'drawer.titles.target', accrue: 'drawer.titles.accrue' } as const;

export function WorkforceDrawer({ kind, data, onClose }: { kind: WorkforceDrawerKind | null; data: WorkforceOverviewDto; onClose: () => void }) {
  const { t } = useTranslation(['workforce', 'common']);
  const [code, setCode] = useState('EMP-01');
  const [name, setName] = useState('Bilal Ahmed');
  const [ratePct, setRatePct] = useState('3.5');
  const [employeeId, setEmployeeId] = useState(data.employees[0]?.id ?? '');
  const [targetMajor, setTargetMajor] = useState('500000');
  const [startDate, setStartDate] = useState(data.today.slice(0, 8) + '01');
  const [endDate, setEndDate] = useState(data.today);
  const { createEmployee, createTarget, accrueCommission } = useWorkforceRecurringMutations();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    try {
      const targetEmp = employeeId || data.employees[0]?.id;

      if (kind === 'employee') {
        await createEmployee.mutateAsync({ code, name, commissionEligible: true, commissionRatePct: Number(ratePct) });
        toast.success(t('drawer.toast.employeeAdded', { name }));
      } else if (kind === 'target') {
        await createTarget.mutateAsync({ employeeId: targetEmp, periodType: 'monthly', startDate, endDate, revenueTargetMajor: targetMajor, countTarget: 20 });
        toast.success(t('drawer.toast.targetCreated'));
      } else if (kind === 'accrue') {
        const res = await accrueCommission.mutateAsync({ employeeId: targetEmp, periodStart: startDate, periodEnd: endDate, accrualDate: data.today });

        toast.success(t('drawer.toast.commissionAccrued', { voucherNo: res.payout.voucherNo }));
      }

      onClose();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  return (
    <SheetDialog isOpen={kind !== null} onClose={onClose} title={t(DRAWER_TITLES[kind ?? 'accrue'])} subtitle={t('drawer.subtitle')}>
      <form className="space-y-4" onSubmit={(e) => void handleSubmit(e)}>
        {kind === 'employee' ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Input label={t('drawer.employeeCode')} value={code} onChange={(e) => setCode(e.target.value)} required />
              <Input label={t('drawer.commissionRate')} type="number" step="0.1" value={ratePct} onChange={(e) => setRatePct(e.target.value)} required />
            </div>
            <Input label={t('drawer.fullName')} value={name} onChange={(e) => setName(e.target.value)} required />
          </>
        ) : (
          <>
            <Select label={t('drawer.salesperson')} value={employeeId || data.employees[0]?.id || ''} onChange={setEmployeeId}
              options={data.employees.map((e) => ({ value: e.id, label: `${e.code} — ${e.name} (${e.commissionRatePct}%)` }))} />
            <div className="grid grid-cols-2 gap-3">
              <Input label={t('drawer.periodStart')} type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
              <Input label={t('drawer.periodEnd')} type="date" min={startDate} max={kind === 'accrue' ? data.today : undefined} value={endDate} onChange={(e) => setEndDate(e.target.value)} required />
            </div>
            {kind === 'target' && (
              <Input label={t('drawer.revenueTarget')} isMono value={targetMajor} onChange={(e) => setTargetMajor(e.target.value)} required />
            )}
          </>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button type="submit" disabled={createEmployee.isPending || createTarget.isPending || accrueCommission.isPending}>{t('common:actions.save')}</Button>
        </div>
      </form>
    </SheetDialog>
  );
}
