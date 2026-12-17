import type { Dispatch, SetStateAction } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { BillFreightAllocationMethod, SupplierBillLineRole } from '@tezaccount/shared';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button';
import { IconButton } from '../../components/ui/icon-button';
import { Input } from '../../components/ui/input';
import { useLineEntryKeys } from '../../components/ui/line-entry-keys';
import { Select } from '../../components/ui/select';
import { TableContainer } from '../../components/ui/table-container';
import { isBillExpRowComplete, type BillExpRow } from './supplier-bill-rows';

export interface SupplierBillExpenseRowsProps {
  expAccounts: Array<{ id: string; code: string; name: string }>;
  fixedAssetAccounts: Array<{ id: string; code: string; name: string }>;
  clearingAccountCode?: string;
  expRows: BillExpRow[];
  showTax: boolean;
  allowRoles: boolean;
  canCapitalizeStock?: boolean;
  allowClearing?: boolean;
  allowAssets?: boolean;
  setExpRows: Dispatch<SetStateAction<BillExpRow[]>>;
}

const ASSET_CATEGORIES = ['Equipment', 'Vehicles', 'Furniture & Fixtures', 'Computers & IT', 'Machinery', 'Buildings'].map((c) => ({ value: c, label: c }));
const METHOD_OPTIONS = [{ value: 'slm', label: 'Straight-Line (SLM)' }, { value: 'wdv', label: 'Written-Down (WDV)' }];
const HEAD = 'h-10 px-2 text-start first:ps-4';
const HEAD_NUM = 'h-10 px-2 text-end';
const CELL = 'px-2 py-2 first:ps-4';

function encodeRoleChoice(row: BillExpRow): string {
  if (row.lineRole === 'capitalize_stock') {
    return row.allocationMethod === 'by_qty' ? 'capitalize_qty' : 'capitalize_value';
  }

  return row.lineRole ?? 'expense';
}

function AssetFields({ row, onChange }: { row: BillExpRow; onChange: (patch: Partial<BillExpRow>) => void }) {
  return (
    <div className="grid min-w-[560px] grid-cols-5 gap-2 rounded-lg bg-ui-bg-subtle p-3">
      <Input label="Asset Code" placeholder="e.g. FA-010" value={row.assetCode ?? ''} onChange={(e) => onChange({ assetCode: e.target.value })} isMono />
      <Select label="Category" value={row.assetCategory ?? 'Equipment'} options={ASSET_CATEGORIES} onChange={(assetCategory) => onChange({ assetCategory })} />
      <Input label="Life (Months)" type="number" min={1} max={600} value={row.usefulLifeMonths ?? '60'} onChange={(e) => onChange({ usefulLifeMonths: e.target.value })} isMono />
      <Select
        label="Method" value={row.depreciationMethod ?? 'slm'} options={METHOD_OPTIONS}
        onChange={(v) => onChange({ depreciationMethod: v as 'slm' | 'wdv', wdvRatePct: v === 'wdv' ? (row.wdvRatePct || '20') : '' })}
      />
      {row.depreciationMethod === 'wdv' && (
        <Input label="WDV % / yr" type="number" min={0.01} max={100} step="0.01" placeholder="20" value={row.wdvRatePct ?? ''} onChange={(e) => onChange({ wdvRatePct: e.target.value })} isMono />
      )}
    </div>
  );
}

export function SupplierBillExpenseRows({
  expAccounts, fixedAssetAccounts, clearingAccountCode, expRows, showTax, allowRoles,
  canCapitalizeStock = false, allowClearing = false, allowAssets = false, setExpRows,
}: SupplierBillExpenseRowsProps) {
  const { t } = useTranslation(['purchases', 'common']);
  const onAddExp = () => setExpRows((p) => [...p, { key: `e-${Date.now()}`, lineRole: 'expense', accountCode: '', description: '', amount: '', taxRatePct: '0' }]);
  const lineKeys = useLineEntryKeys(expRows.length, onAddExp);
  const colCount = (allowRoles ? 5 : 4) + (showTax ? 1 : 0);
  const roleOptions = [
    { value: 'expense', label: t('lines.roleExpense') },
    ...(canCapitalizeStock ? [
      { value: 'capitalize_value', label: t('lines.roleCapitalizeValue') },
      { value: 'capitalize_qty', label: t('lines.roleCapitalizeQty') },
    ] : []),
    ...(allowClearing ? [{ value: 'landed_cost_clearing', label: t('lines.roleClearing') }] : []),
    ...(allowAssets ? [{ value: 'fixed_asset', label: t('lines.roleFixedAsset') }] : []),
  ];

  function onUpdateExp(idx: number, patch: Partial<BillExpRow>) {
    setExpRows((p) => p.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }

  function handleChoiceChange(idx: number, choice: string) {
    if (choice === 'capitalize_value' || choice === 'capitalize_qty') {
      const allocationMethod: BillFreightAllocationMethod = choice === 'capitalize_qty' ? 'by_qty' : 'by_value';

      onUpdateExp(idx, { lineRole: 'capitalize_stock', allocationMethod, accountCode: clearingAccountCode ?? '' });
    } else if (choice === 'landed_cost_clearing') {
      onUpdateExp(idx, { lineRole: 'landed_cost_clearing', allocationMethod: undefined, accountCode: clearingAccountCode ?? '' });
    } else if (choice === 'fixed_asset') {
      onUpdateExp(idx, {
        lineRole: 'fixed_asset', allocationMethod: undefined, accountCode: fixedAssetAccounts[0]?.code ?? '',
        assetCategory: 'Equipment', usefulLifeMonths: '60', depreciationMethod: 'slm', wdvRatePct: '',
      });
    } else {
      onUpdateExp(idx, { lineRole: 'expense', allocationMethod: undefined, accountCode: '' });
    }
  }

  function renderAccount(idx: number, row: BillExpRow, role: SupplierBillLineRole) {
    if (role === 'capitalize_stock' || role === 'landed_cost_clearing') {
      const label = t(role === 'capitalize_stock' ? 'lines.stockCostTarget' : 'lines.roleClearing');

      return <div className="w-52"><Input aria-label={label} value={label} disabled readOnly /></div>;
    }

    const pool = role === 'fixed_asset' ? fixedAssetAccounts : expAccounts;

    return (
      <Select
        searchable ariaLabel={role === 'fixed_asset' ? t('lines.roleFixedAsset') : t('lines.expenseAccount')} placeholder={t('lines.searchExpenseAccount')}
        className="w-52" value={row.accountCode} options={pool.map((a) => ({ value: a.code, label: `${a.code} · ${a.name}` }))}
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
        <div>
          <h3 className="text-sm font-semibold text-ui-fg-base">{t('lines.expensesTitle')}</h3>
          <p className="mt-0.5 text-xs text-ui-fg-muted">{t('lines.expenseAccountingNote')}</p>
        </div>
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
                        <Select ariaLabel={t('lines.lineType')} className="w-64" value={encodeRoleChoice(row)} options={roleOptions} onChange={(v) => handleChoiceChange(idx, v)} />
                      </td>
                    )}
                    <td className={CELL}>{renderAccount(idx, row, role)}</td>
                    <td className={CELL}>
                      <div className="min-w-48">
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
                      <IconButton variant="transparent" size="xs" aria-label={t('lines.removeExpense', { n: idx + 1 })} onClick={() => setExpRows((p) => p.filter((_, i) => i !== idx))}>
                        <Trash2 />
                      </IconButton>
                    </td>
                  </tr>
                  {role === 'fixed_asset' && (
                    <tr>
                      <td colSpan={colCount} className="px-4 pb-3">
                        <AssetFields row={row} onChange={(patch) => onUpdateExp(idx, patch)} />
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
