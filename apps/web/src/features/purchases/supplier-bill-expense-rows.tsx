import { Plus, Trash2 } from 'lucide-react';
import type { SupplierBillLineRole } from '@tezaccount/shared';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button';
import { IconButton } from '../../components/ui/icon-button';
import { Input } from '../../components/ui/input';
import { useLineEntryKeys } from '../../components/ui/line-entry-keys';
import { Select } from '../../components/ui/select';
import { TableContainer } from '../../components/ui/table-container';
import { SupplierBillAssetFields } from './supplier-bill-asset-fields';
import type { BillExpRow } from './supplier-bill-lines-section';
import { isBillExpRowComplete } from './supplier-bill-row-validation';

export interface SupplierBillExpenseRowsProps {
  expAccounts: Array<{ id: string; code: string; name: string }>;
  fixedAssetAccounts: Array<{ id: string; code: string; name: string }>;
  clearingAccountCode?: string;
  expRows: BillExpRow[];
  showTax: boolean;
  allowRoles: boolean;
  onAddExp: () => void;
  onUpdateExp: (idx: number, patch: Partial<BillExpRow>) => void;
  onRemoveExp: (idx: number) => void;
}

const ROLE_OPTIONS: Array<{ value: SupplierBillLineRole; label: string }> = [
  { value: 'expense', label: 'Expense' },
  { value: 'landed_cost_clearing', label: 'Landed Cost Clearing' },
  { value: 'fixed_asset', label: 'Fixed Asset' },
];

const HEAD = 'h-10 px-2 text-start first:ps-4';
const HEAD_NUM = 'h-10 px-2 text-end';
const CELL = 'px-2 py-2 first:ps-4';

export function SupplierBillExpenseRows({
  expAccounts, fixedAssetAccounts, clearingAccountCode, expRows, showTax, allowRoles, onAddExp, onUpdateExp, onRemoveExp,
}: SupplierBillExpenseRowsProps) {
  const { t } = useTranslation(['purchases', 'common']);
  const lineKeys = useLineEntryKeys(expRows.length, onAddExp);
  const colCount = (allowRoles ? 5 : 4) + (showTax ? 1 : 0);

  function handleRoleChange(idx: number, nextRole: SupplierBillLineRole) {
    if (nextRole === 'landed_cost_clearing') {
      onUpdateExp(idx, { lineRole: nextRole, accountCode: clearingAccountCode ?? '' });

      return;
    }

    if (nextRole === 'fixed_asset') {
      onUpdateExp(idx, {
        lineRole: nextRole,
        accountCode: fixedAssetAccounts[0]?.code ?? '',
        assetCategory: 'Equipment',
        usefulLifeMonths: '60',
        depreciationMethod: 'slm',
        wdvRatePct: '',
      });

      return;
    }

    onUpdateExp(idx, { lineRole: nextRole, accountCode: '' });
  }

  function renderAccount(idx: number, row: BillExpRow, role: SupplierBillLineRole) {
    if (role === 'landed_cost_clearing') {
      return (
        <div className="w-56">
          <Input aria-label="Clearing Account" value="Landed Cost Clearing" disabled readOnly />
        </div>
      );
    }

    const pool = role === 'fixed_asset' ? fixedAssetAccounts : expAccounts;

    return (
      <Select
        searchable
        ariaLabel={role === 'fixed_asset' ? 'Asset Nominal' : t('lines.expenseAccount')}
        placeholder={t('lines.searchExpenseAccount')}
        className="w-56"
        value={row.accountCode}
        options={pool.map((a) => ({ value: a.code, label: `${a.code} · ${a.name}` }))}
        onChange={(accountCode) => {
          onUpdateExp(idx, { accountCode });
          lineKeys.onPicked();
        }}
      />
    );
  }

  return (
    <div className="rounded-lg bg-ui-bg-base shadow-elevation-card-rest">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ui-border-base px-4 py-3">
        <h3 className="text-sm font-semibold text-ui-fg-base">{t('lines.expensesTitle')}</h3>
        <Button type="button" size="xs" variant="outline" className="shrink-0" onClick={onAddExp}>
          <Plus className="size-3.5" /> {t('lines.addExpense')}
        </Button>
      </div>
      {expRows.length === 0 && <p className="px-4 py-3 text-xs text-ui-fg-muted">{t('lines.expenseHint')}</p>}
      {expRows.length > 0 && (
        <TableContainer flush>
          <table className="w-full text-sm">
            <thead>
              <tr>
                {allowRoles && <th className={HEAD}>{t('lines.lineType')}</th>}
                <th className={HEAD}>{t('common:fields.account')}</th>
                <th className={`${HEAD} w-full`}>{t('common:fields.description')}</th>
                <th className={HEAD_NUM}>{t('common:fields.amount')}</th>
                {showTax && <th className={HEAD_NUM}>{t('lines.taxPct')}</th>}
                <th className="relative h-10 w-px ps-2 pe-4"><span className="sr-only">{t('common:fields.actions')}</span></th>
              </tr>
            </thead>
            {expRows.map((row, idx) => {
              const role: SupplierBillLineRole = row.lineRole ?? 'expense';

              return (
                <tbody key={row.key} className={idx > 0 ? 'border-t border-ui-border-base' : undefined} {...lineKeys.rowProps(idx, isBillExpRowComplete(row))}>
                  <tr>
                    {allowRoles && (
                      <td className={CELL}>
                        <Select ariaLabel={t('lines.lineType')} className="w-44" value={role} options={ROLE_OPTIONS} onChange={(v) => handleRoleChange(idx, v as SupplierBillLineRole)} />
                      </td>
                    )}
                    <td className={CELL}>{renderAccount(idx, row, role)}</td>
                    <td className={CELL}>
                      <div className="min-w-56">
                        <Input aria-label={t('common:fields.description')} placeholder={t('lines.descriptionPlaceholder')} value={row.description} onChange={(e) => onUpdateExp(idx, { description: e.target.value })} />
                      </div>
                    </td>
                    <td className={CELL}>
                      <div className="w-28">
                        <Input aria-label={t('common:fields.amount')} isMono className="text-end" value={row.amount} onChange={(e) => onUpdateExp(idx, { amount: e.target.value })} />
                      </div>
                    </td>
                    {showTax && (
                      <td className={CELL}>
                        <div className="w-20">
                          <Input aria-label={t('lines.taxPct')} type="number" min={0} max={100} isMono className="text-end" value={row.taxRatePct} onChange={(e) => onUpdateExp(idx, { taxRatePct: e.target.value })} />
                        </div>
                      </td>
                    )}
                    <td data-line-actions="" className="w-px py-2 ps-2 pe-4 text-end">
                      <IconButton variant="transparent" size="xs" aria-label={t('lines.removeExpense', { n: idx + 1 })} onClick={() => onRemoveExp(idx)}>
                        <Trash2 />
                      </IconButton>
                    </td>
                  </tr>
                  {role === 'fixed_asset' && (
                    <tr>
                      <td colSpan={colCount} className="px-4 pb-3">
                        <SupplierBillAssetFields row={row} onChange={(patch) => onUpdateExp(idx, patch)} />
                      </td>
                    </tr>
                  )}
                </tbody>
              );
            })}
          </table>
        </TableContainer>
      )}
    </div>
  );
}
