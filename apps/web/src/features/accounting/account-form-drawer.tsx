import { useState, type ChangeEvent, type FormEvent } from 'react';
import { CURRENCIES_148 } from '@tezaccount/shared';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { useSmartSettings } from '../settings/smart-settings.queries';
import { categoryLabel, type AccountSectionDto } from './accounting.types';
import { useAccountMutations } from './accounts.queries';
import { apiErrorMessage } from '../../app/api-error-message';

const CURRENCY_OPTIONS = CURRENCIES_148.map((c) => ({ value: c.code, label: `${c.code} · ${c.name}` }));

export interface EditableAccountSeed {
  id: string;
  code: string;
  name: string;
  sectionId: string;
  currencyCode?: string;
  isBankOrCash: boolean;
  allowPaymentReceipt: boolean;
  allowOverdraft: boolean;
  bankName: string | null;
  bankAccountNo: string | null;
  iban: string | null;
  isSystemAccount: boolean;
  status: string;
}

export interface AccountFormDrawerProps {
  isOpen: boolean;
  sections: AccountSectionDto[];
  defaultSectionId?: string;
  suggestedCode?: string;
  isBankOnly?: boolean;
  today: string;
  editing?: EditableAccountSeed | null;
  onClose: () => void;
}

export function AccountFormDrawer({ isOpen, sections, defaultSectionId, suggestedCode = '', isBankOnly = false, today, editing, onClose }: AccountFormDrawerProps) {
  const { t } = useTranslation(['accounting', 'common']);
  const isEdit = Boolean(editing);
  const fxEnabled = Boolean(useSmartSettings().data?.modules.fx);
  const mutations = useAccountMutations();
  const [form, setForm] = useState({
    code: editing?.code ?? suggestedCode,
    name: editing?.name ?? '',
    sectionId: editing?.sectionId ?? defaultSectionId ?? sections[0]?.id ?? '',
    currencyCode: editing?.currencyCode ?? 'PKR',
    isBankOrCash: editing?.isBankOrCash ?? isBankOnly,
    bankName: editing?.bankName ?? '',
    bankAccountNo: editing?.bankAccountNo ?? '',
    iban: editing?.iban ?? '',
    allowOverdraft: editing?.allowOverdraft ?? false,
    openingBalance: '',
    openingExchangeRate: '',
    openingDate: today,
  });
  const [status, setStatus] = useState<'active' | 'inactive'>(editing?.status === 'inactive' ? 'inactive' : 'active');
  const { code, name, sectionId, currencyCode, isBankOrCash, bankName, bankAccountNo, iban, allowOverdraft, openingBalance, openingExchangeRate, openingDate } = form;
  const patch = (next: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...next }));
  const text = (key: Exclude<keyof typeof form, 'sectionId' | 'currencyCode' | 'isBankOrCash' | 'allowOverdraft'>) => ({
    value: form[key],
    onChange: (e: ChangeEvent<HTMLInputElement>) => patch({ [key]: e.target.value }),
  });
  const selectedSection = sections.find((s) => s.id === sectionId);
  const showBankFields = isEdit ? Boolean(editing?.isBankOrCash) : isBankOnly || selectedSection?.code === '2309' || (selectedSection?.category === 'asset' && isBankOrCash);
  const showFx = !isEdit && showBankFields && fxEnabled && currencyCode !== 'PKR';
  const isBusy = mutations.createAccount.isPending || mutations.updateAccount.isPending;
  const submitIdleLabel = isEdit ? t('common:actions.saveChanges') : t('form.createSubmit');
  const addTitle = isBankOnly ? t('form.addBank') : t('form.addAccount');
  const drawerTitle = isEdit ? t('form.editTitle', { code: editing?.code }) : addTitle;

  function handleSectionChange(nextId: string) {
    const isAsset = sections.find((s) => s.id === nextId)?.category === 'asset';

    patch(isAsset ? { sectionId: nextId } : { sectionId: nextId, isBankOrCash: false });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    if (isBusy) {
      return;
    }

    try {
      if (isEdit && editing) {
        await mutations.updateAccount.mutateAsync({
          accountId: editing.id,
          payload: {
            name: name.trim(), allowOverdraft: showBankFields ? allowOverdraft : undefined,
            bankName: showBankFields ? bankName.trim() || null : undefined,
            bankAccountNo: showBankFields ? bankAccountNo.trim() || null : undefined, iban: showBankFields ? iban.trim() || null : undefined,
            status: editing.isSystemAccount ? undefined : status,
          },
        });
        toast.success(t('form.updated', { code: editing.code }));
      } else {
        const cleanedOpening = openingBalance.replace(/,/g, '').trim();
        const acctCurrency = showBankFields && fxEnabled ? currencyCode : 'PKR';

        await mutations.createAccount.mutateAsync({
          code: code.trim(), name: name.trim(), sectionId, currencyCode: acctCurrency,
          isBankOrCash: showBankFields, allowPaymentReceipt: showBankFields,
          allowOverdraft: showBankFields ? allowOverdraft : false,
          bankName: showBankFields && bankName.trim() ? bankName.trim() : undefined,
          bankAccountNo: showBankFields && bankAccountNo.trim() ? bankAccountNo.trim() : undefined,
          iban: showBankFields && iban.trim() ? iban.trim() : undefined,
          openingBalanceMajor: cleanedOpening || undefined,
          openingExchangeRate: cleanedOpening && acctCurrency !== 'PKR' && openingExchangeRate.trim() ? openingExchangeRate.trim() : undefined,
          openingDate: cleanedOpening ? openingDate : undefined,
        });
        toast.success(t('form.created', { code: code.trim(), name: name.trim() }));
      }

      onClose();
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  return (
    <SheetDialog isOpen={isOpen} onClose={onClose} title={drawerTitle} subtitle={isEdit ? t('form.editSubtitle') : t('form.createSubtitle')}>
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input label={t('form.code')} {...text('code')} disabled={isEdit} placeholder={t('form.codePlaceholder')} required />
          <Input label={t('form.name')} {...text('name')} placeholder={t('form.namePlaceholder')} required />
        </div>

        {!isEdit && !isBankOnly && (
          <Select
            label={t('form.section')} value={sectionId} onChange={handleSectionChange}
            options={sections.map((s) => ({ value: s.id, label: `${s.code} · ${s.name}`, description: categoryLabel(t, s.category) }))}
          />
        )}

        {!isEdit && !isBankOnly && selectedSection?.category === 'asset' && selectedSection.code !== '2309' && (
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-ui-fg-subtle">
            <input type="checkbox" checked={isBankOrCash} onChange={(e) => patch({ isBankOrCash: e.target.checked })} className="size-4 accent-emerald-600" />
            <span>{t('form.enableBank')}</span>
          </label>
        )}

        {showBankFields && (
          <div className="space-y-3 rounded-lg border border-ui-border-base bg-ui-bg-subtle p-3">
            {!isEdit && fxEnabled && (
              <Select searchable label="Account Currency" value={currencyCode} options={CURRENCY_OPTIONS} onChange={(next) => patch({ currencyCode: next })} />
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input label={t('form.bankName')} {...text('bankName')} placeholder={t('form.bankPlaceholder')} />
              <Input label={t('form.accountNo')} {...text('bankAccountNo')} placeholder="0281-0104455123" />
            </div>
            <Input label={t('form.ibanLabel')} {...text('iban')} placeholder="PK36MEZN0002810104455123" />
            <label className="flex cursor-pointer items-center justify-between gap-3 pt-1">
              <div>
                <p className="text-xs font-semibold text-ui-fg-base">{t('form.overdraft')}</p>
                <p className="text-[11px] text-ui-fg-muted">{t('form.overdraftHelp')}</p>
              </div>
              <input type="checkbox" checked={allowOverdraft} onChange={(e) => patch({ allowOverdraft: e.target.checked })} className="size-4 shrink-0 accent-emerald-600" />
            </label>
          </div>
        )}

        {!isEdit && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label={showFx ? `Opening Balance (${currencyCode}, Optional)` : t('form.openingBalance')}
                inputMode="decimal" {...text('openingBalance')} placeholder="0.00"
              />
              <Input label={t('form.openingDate')} type="date" {...text('openingDate')} />
            </div>
            {showFx && openingBalance.trim() !== '' && (
              <Input
                label={`Opening Exchange Rate (1 ${currencyCode} = PKR)`}
                inputMode="decimal" {...text('openingExchangeRate')} placeholder="e.g. 280.0000" isMono
              />
            )}
          </div>
        )}

        {isEdit && editing && !editing.isSystemAccount && (
          <Select
            label={t('form.status')} value={status} onChange={(val) => setStatus(val as 'active' | 'inactive')}
            options={[{ value: 'active', label: t('common:status.active') }, { value: 'inactive', label: t('form.inactiveOption') }]}
          />
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button type="submit" variant="primary" size="sm" disabled={isBusy}>{isBusy ? t('common:states.saving') : submitIdleLabel}</Button>
        </div>
      </form>
    </SheetDialog>
  );
}
