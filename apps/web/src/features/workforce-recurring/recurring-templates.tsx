import { useState, type FormEvent } from 'react';
import { Pause, Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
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
import { useMastersOverview } from '../masters/masters.queries';
import type { RecurringOverviewDto } from './workforce-recurring.api';
import { useWorkforceRecurringMutations } from './workforce-recurring.queries';
import { usePagedRows } from './workforce-targets-panel';

type WorkforceKey = ParseKeys<'workforce'>;

export const TPL_TYPE_KEYS: Record<string, WorkforceKey> = {
  EP: 'templateTypesShort.EP', ER: 'templateTypesShort.ER', SI: 'templateTypesShort.SI', JN: 'templateTypesShort.JN',
};
export const PATTERN_KEYS: Record<string, WorkforceKey> = {
  daily: 'patterns.daily', weekly: 'patterns.weekly', monthly: 'patterns.monthly', ordinal: 'patterns.ordinal', yearly: 'patterns.yearly',
};

interface RecurringTemplatesTableProps {
  templates: RecurringOverviewDto['templates'];
  today: string;
  runPending: boolean;
  togglePending: boolean;
  onRun?: (id: string) => void;
  onToggle?: (id: string, status: string) => void;
}

export function RecurringTemplatesTable({ templates, today, runPending, togglePending, onRun, onToggle }: RecurringTemplatesTableProps) {
  const { t } = useTranslation(['workforce', 'common']);
  const { pageRows, bar } = usePagedRows(templates);

  function keyLabel(keys: Record<string, WorkforceKey>, value: string): string {
    const key = keys[value];

    return key ? t(key) : value;
  }

  return (
    <>
      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="min-w-56">{t('recurringTable.schedule')}</TableHeaderCell>
              <TableHeaderCell className="w-36">{t('recurringTable.nextRun')}</TableHeaderCell>
              <TableHeaderCell className="w-32">{t('common:fields.status')}</TableHeaderCell>
              <TableActionsHeaderCell />
            </tr>
          </TableHead>
          <TableBody>
            {pageRows.length === 0 && <TableEmptyRow colSpan={4}>{t('recurringTable.empty')}</TableEmptyRow>}
            {pageRows.map((tpl) => {
              const due = Boolean(onRun && tpl.status === 'active' && tpl.nextRunDate && tpl.nextRunDate <= today);
              const toggleable = Boolean(onToggle && (tpl.status === 'active' || tpl.status === 'paused'));
              const active = tpl.status === 'active';

              return (
                <TableRow key={tpl.id}>
                  <TableCell className="max-w-80">
                    <p className="truncate font-medium text-ui-fg-base" title={tpl.name}>{tpl.name}</p>
                    <p className="truncate text-xs text-ui-fg-muted">{keyLabel(TPL_TYPE_KEYS, tpl.templateType)} · {keyLabel(PATTERN_KEYS, tpl.pattern)}</p>
                  </TableCell>
                  <TableCell className="font-mono-num">{tpl.nextRunDate ?? '—'}</TableCell>
                  <TableCell><StatusBadge status={tpl.status} /></TableCell>
                  <TableActionsCell>
                    <RowActionMenu
                      groups={[
                        [due && { label: t('recurringTable.run'), icon: <Play />, disabled: runPending, onClick: () => onRun?.(tpl.id) }],
                        [toggleable && {
                          label: active ? t('recurringTable.pause') : t('recurringTable.resume'),
                          icon: active ? <Pause /> : <Play />,
                          disabled: togglePending,
                          onClick: () => onToggle?.(tpl.id, tpl.status),
                        }],
                      ]}
                    />
                  </TableActionsCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
      {bar}
    </>
  );
}

const TEMPLATE_TYPES = ['EP', 'ER', 'SI', 'JN'] as const;
const PATTERNS = ['daily', 'weekly', 'monthly', 'ordinal', 'yearly'] as const;

type TemplateType = (typeof TEMPLATE_TYPES)[number];

const accountOptions = (accounts: RecurringOverviewDto['bankAccounts']) => accounts.map((a) => ({ value: a.code, label: `${a.code} — ${a.name}` }));

export function RecurringDrawer({ isOpen, data, onClose }: { isOpen: boolean; data: RecurringOverviewDto; onClose: () => void }) {
  const { t } = useTranslation(['workforce', 'common']);
  const mastersQuery = useMastersOverview();
  const [templateType, setTemplateType] = useState<TemplateType>('EP');
  const [name, setName] = useState('Monthly Shop Rent');
  const [pattern, setPattern] = useState('monthly');
  const [nextRunDate, setNextRunDate] = useState(data.today);
  const [amountMajor, setAmountMajor] = useState('45000');
  const [offsetCode, setOffsetCode] = useState(data.expenseAccounts[0]?.code ?? '710101');
  const [bankCode, setBankCode] = useState(data.bankAccounts[0]?.code ?? '230902');
  const [customerId, setCustomerId] = useState('');
  const [productId, setProductId] = useState('');
  const [qty, setQty] = useState('1');
  const [processAsDraft, setProcessAsDraft] = useState('false');
  const { createTemplate } = useWorkforceRecurringMutations();

  const customers = mastersQuery.data?.customers ?? [];
  const products = mastersQuery.data?.products ?? [];
  const activeCustomerId = customerId || customers[0]?.id || '';
  const activeProductId = productId || products[0]?.id || '';

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    try {
      const payload =
        templateType === 'SI'
          ? { memo: name, customerId: activeCustomerId, invoiceLines: [{ productId: activeProductId, qty: Number(qty) || 1, taxRatePct: 0 }] }
          : { memo: name, offsetAccountCode: offsetCode, bankAccountCode: bankCode, amountMajor };

      await createTemplate.mutateAsync({
        templateType, name, processAsDraft: templateType !== 'SI' && processAsDraft === 'true', pattern, intervalCount: 1, nextRunDate, payload,
      });
      toast.success(t('recurringDrawer.toast.scheduled', { name }));
      onClose();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  return (
    <SheetDialog isOpen={isOpen} onClose={onClose} title={t('recurringDrawer.title')} subtitle={t('recurringDrawer.subtitle')}>
      <form className="space-y-4" onSubmit={(e) => void handleSubmit(e)}>
        <Select label={t('recurringDrawer.transactionType')} value={templateType}
          onChange={(v) => setTemplateType(TEMPLATE_TYPES.find((type) => type === v) ?? 'EP')}
          options={TEMPLATE_TYPES.map((type) => ({ value: type, label: t(`templateTypesLong.${type}`) }))} />
        <Input label={t('recurringDrawer.templateName')} value={name} onChange={(e) => setName(e.target.value)} required />
        <div className="grid grid-cols-2 gap-3">
          <Select label={t('recurringDrawer.frequency')} value={pattern} onChange={setPattern}
            options={PATTERNS.map((value) => ({ value, label: t(`patterns.${value}`) }))} />
          <Input label={t('recurringDrawer.nextRunDate')} type="date" value={nextRunDate} onChange={(e) => setNextRunDate(e.target.value)} required />
        </div>

        {templateType === 'SI' ? (
          <>
            <Select searchable label={t('common:fields.customer')} placeholder={t('recurringDrawer.searchCustomer')}
              value={activeCustomerId} onChange={setCustomerId} options={customers.map((c) => ({ value: c.id, label: c.businessName }))} />
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <Select searchable label={t('recurringDrawer.productService')} placeholder={t('recurringDrawer.searchProduct')}
                  value={activeProductId} onChange={setProductId} options={products.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }))} />
              </div>
              <Input label={t('common:fields.quantity')} type="number" min="1" step="1" inputMode="numeric" isMono value={qty} onChange={(e) => setQty(e.target.value)} required />
            </div>
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Input label={t('recurringDrawer.amount')} isMono value={amountMajor} onChange={(e) => setAmountMajor(e.target.value)} required />
              <Select label={t('recurringDrawer.postingBehavior')} value={processAsDraft} onChange={setProcessAsDraft}
                options={[{ value: 'false', label: t('recurringDrawer.autoPost') }, { value: 'true', label: t('recurringDrawer.saveDraft') }]} />
            </div>
            <Select searchable label={templateType === 'ER' ? t('recurringDrawer.incomeAccount') : t('recurringDrawer.expenseAccount')}
              placeholder={t('recurringDrawer.searchAccount')} value={offsetCode} onChange={setOffsetCode} options={accountOptions(data.expenseAccounts)} />
            <Select label={templateType === 'JN' ? t('recurringDrawer.counterAccount') : t('recurringDrawer.bankAccount')}
              value={bankCode} onChange={setBankCode} options={accountOptions(data.bankAccounts)} />
          </>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button type="submit" disabled={createTemplate.isPending}>{t('recurringDrawer.save')}</Button>
        </div>
      </form>
    </SheetDialog>
  );
}
