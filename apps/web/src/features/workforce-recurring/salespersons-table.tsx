import { useState, type FormEvent } from 'react';
import { Archive, Pencil, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { ActionMenu } from '../../components/ui/action-menu';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { StatusBadge } from '../../components/ui/status-badge';
import { TableContainer } from '../../components/ui/table-container';
import type { WorkforceOverviewDto } from './workforce-recurring.api';
import { useWorkforceRecurringMutations } from './workforce-recurring.queries';

type EmployeeDto = WorkforceOverviewDto['employees'][number];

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
    <div className="space-y-2">
      <h3 className="text-sm font-medium text-[var(--ui-fg-base)]">
        {t('salespersons.title', { count: employees.length })}
      </h3>
      <TableContainer>
        <table className="w-full min-w-[620px] table-fixed text-start">
          <colgroup>
            <col style={{ width: '14%' }} />
            <col style={{ width: '28%' }} />
            <col style={{ width: '20%' }} />
            <col style={{ width: '14%' }} />
            <col style={{ width: '14%' }} />
            <col style={{ width: 64 }} />
          </colgroup>
          <thead>
            <tr>
              <th className="px-3.5 py-2.5 text-start">{t('common:fields.code')}</th>
              <th className="px-3.5 py-2.5 text-start">{t('common:fields.name')}</th>
              <th className="px-3.5 py-2.5 text-start">{t('common:fields.phone')}</th>
              <th className="px-3.5 py-2.5 text-end">{t('salespersons.commissionPct')}</th>
              <th className="px-3.5 py-2.5 text-start">{t('common:fields.status')}</th>
              <th className="ui-actions px-3.5 py-2.5 text-end" aria-label={t('common:fields.actions')} />
            </tr>
          </thead>
          <tbody>
            {employees.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-[var(--ui-fg-muted)]">{t('salespersons.empty')}</td></tr>
            ) : (
              employees.map((emp) => (
                <tr key={emp.id}>
                  <td className="font-mono-num truncate px-3.5 py-2 text-[var(--ui-fg-muted)]">{emp.code}</td>
                  <td className="truncate px-3.5 py-2 font-medium text-[var(--ui-fg-base)]" title={emp.name}>{emp.name}</td>
                  <td className="truncate px-3.5 py-2 text-[var(--ui-fg-muted)]">{emp.phone ?? '—'}</td>
                  <td className="font-mono-num whitespace-nowrap px-3.5 py-2 text-end text-[var(--ui-fg-base)]">{emp.commissionRatePct}%</td>
                  <td className="whitespace-nowrap px-3.5 py-2"><StatusBadge status={emp.status} /></td>
                  <td className="whitespace-nowrap px-3.5 py-2 text-end">
                    <ActionMenu
                      variant="icon"
                      ariaLabel={`${t('common:fields.actions')} ${emp.name}`}
                      items={[
                        { label: t('common:actions.edit'), icon: <Pencil />, onClick: () => openEdit(emp) },
                        {
                          label: emp.status === 'active' ? t('salespersons.archive') : t('salespersons.activate'),
                          icon: emp.status === 'active' ? <Archive /> : <RotateCcw />,
                          disabled: updateEmployee.isPending,
                          separatorBefore: true,
                          onClick: () => void handleToggle(emp),
                        },
                      ]}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </TableContainer>

      <SheetDialog isOpen={editing !== null} onClose={() => setEditing(null)} title={t('salespersons.editTitle')} size="md">
        <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
          <Input label={t('common:fields.name')} value={name} onChange={(e) => setName(e.target.value)} required />
          <Input label={t('common:fields.phone')} value={phone} onChange={(e) => setPhone(e.target.value)} />
          <Input label={t('drawer.commissionRate')} type="number" step="0.1" min="0" max="100" isMono value={commissionPct} onChange={(e) => setCommissionPct(e.target.value)} required />
          <div className="flex justify-end gap-2 border-t border-[var(--ui-border-base)] pt-3">
            <Button type="button" variant="outline" onClick={() => setEditing(null)}>{t('common:actions.cancel')}</Button>
            <Button type="submit" variant="primary" disabled={updateEmployee.isPending}>{t('common:actions.saveChanges')}</Button>
          </div>
        </form>
      </SheetDialog>
    </div>
  );
}
