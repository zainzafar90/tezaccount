import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { PostCashVoucherInput } from '@tezaccount/shared';
import { apiErrorMessage } from '../../app/api-error-message';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { QueryErrorState } from '../../components/ui/query-error-state';
import { Select } from '../../components/ui/select';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { usePostingForm } from '../../components/ui/use-posting-form';
import { useExpenseForm, useQuickExpenseMutation } from './banking.queries';
import type { ExpenseFormDto } from './banking.types';
import { resolveExpenseHeadOptions } from './quick-expense-heads';

interface QuickExpenseDraft {
  amount: string;
  paidFromCode: string;
  headValue: string;
  note: string;
}

const AMOUNT_PATTERN = /^\d+(\.\d{1,2})?$/;

export function isExpenseAmountValid(amount: string): boolean {
  const trimmed = amount.trim();

  return AMOUNT_PATTERN.test(trimmed) && Number(trimmed) > 0;
}

export function canPostExpense(draft: QuickExpenseDraft, offsetCode: string | null): boolean {
  return isExpenseAmountValid(draft.amount) && draft.paidFromCode !== '' && Boolean(offsetCode);
}

export function buildExpenseVoucher(params: {
  draft: QuickExpenseDraft;
  offsetCode: string;
  headLabel: string;
  today: string;
}): PostCashVoucherInput {
  const note = params.draft.note.trim();

  return {
    docType: 'EP',
    voucherDate: params.today,
    bankAccountCode: params.draft.paidFromCode,
    offsetAccountCode: params.offsetCode,
    amountMajor: params.draft.amount.trim(),
    memo: (note ? `${params.headLabel}: ${note}` : params.headLabel).slice(0, 500),
  };
}

function QuickExpenseForm({ data, onClose }: { data: ExpenseFormDto; onClose: () => void }) {
  const { t } = useTranslation(['banking', 'common']);
  const mutation = useQuickExpenseMutation();
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [draft, setDraft] = useState<QuickExpenseDraft>({
    amount: '',
    paidFromCode: data.defaults.cashAccountCode ?? '',
    headValue: '',
    note: '',
  });
  const heads = useMemo(() => resolveExpenseHeadOptions(data.expenseAccounts), [data.expenseAccounts]);
  const selected = heads.find((h) => h.value === draft.headValue);
  const headLabel = selected?.headKey ? t(`banking:quickExpense.heads.${selected.headKey}`) : (selected?.accountName ?? '');
  const canSave = canPostExpense(draft, selected?.code ?? null) && !mutation.isPending;
  const { formProps, postButtonProps } = usePostingForm(() => handlePost());

  function update<K extends keyof QuickExpenseDraft>(key: K, value: QuickExpenseDraft[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  async function handlePost() {
    if (!canSave || !selected) {
      return;
    }

    try {
      const payload = buildExpenseVoucher({ draft, offsetCode: selected.code, headLabel, today: data.today });
      const res = await mutation.mutateAsync({ payload, idempotencyKey });

      toast.success(t('banking:drawer.expenseSaved', { voucherNo: res.voucher.voucherNo }));
      onClose();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  return (
    <form {...formProps} className="space-y-4">
      <Input
        id="quick-expense-amount"
        label={t('banking:quickExpense.amount')}
        value={draft.amount}
        inputMode="decimal"
        onChange={(e) => update('amount', e.target.value)}
        isMono
        autoFocus
        required
      />
      <Select
        label={t('banking:quickExpense.paidFrom')}
        value={draft.paidFromCode}
        options={data.paymentAccounts.map((b) => ({ value: b.code, label: b.name }))}
        onChange={(v) => update('paidFromCode', v)}
      />
      {!data.defaults.cashAccountCode && (
        <p className="text-xs text-amber-700 dark:text-amber-300">{t('banking:quickExpense.noCash')}</p>
      )}
      <Select
        searchable
        label={t('banking:quickExpense.expenseHead')}
        placeholder={t('banking:quickExpense.chooseHead')}
        value={draft.headValue}
        options={heads.map((h) => ({
          value: h.value,
          label: h.headKey ? t(`banking:quickExpense.heads.${h.headKey}`) : h.accountName,
        }))}
        onChange={(v) => update('headValue', v)}
      />
      <Input
        id="quick-expense-note"
        label={t('banking:quickExpense.note')}
        value={draft.note}
        onChange={(e) => update('note', e.target.value)}
      />
      <p className="text-xs text-ui-fg-muted">{t('banking:quickExpense.hint')}</p>
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onClose}>
          {t('common:actions.cancel')}
        </Button>
        <Button {...postButtonProps} disabled={!canSave}>
          {mutation.isPending ? t('common:states.saving') : t('banking:quickExpense.post')}
        </Button>
      </div>
    </form>
  );
}

export function QuickExpenseDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation('banking');
  const overview = useExpenseForm();

  return (
    <SheetDialog isOpen={open} title={t('quickExpense.title')} size="md" onClose={onClose}>
      {overview.data && <QuickExpenseForm data={overview.data} onClose={onClose} />}
      {!overview.data && overview.isError && (
        <QueryErrorState title={t('quickExpense.loadFailed')} error={overview.error} onRetry={() => void overview.refetch()} />
      )}
      {!overview.data && !overview.isError && (
        <p className="py-8 text-center text-sm text-ui-fg-muted">{t('quickExpense.loading')}</p>
      )}
    </SheetDialog>
  );
}
