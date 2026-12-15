import { convertTxnToBaseMinor } from '@tezaccount/accounting-core';
import { CURRENCY_BY_CODE, minorToNumber, normalizeExchangeRateString, toMinor } from '@tezaccount/shared';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import type { BankingDrawerMode, BankingEntryForm, BankingOverviewDto } from './banking.types';

function bankCurrency(data: BankingOverviewDto, code: string): string {
  return (data.bankAccounts.find((b) => b.code === code)?.currencyCode ?? 'PKR').toUpperCase();
}

export function isDualForeignTransfer(data: BankingOverviewDto, form: BankingEntryForm): boolean {
  const from = bankCurrency(data, form.fromCode);
  const to = bankCurrency(data, form.toCode);

  return from !== 'PKR' && to !== 'PKR' && from !== to;
}

function previewTransferBase(amount: string, rate: string, foreignCcy: string): number | null {
  try {
    const digits = CURRENCY_BY_CODE.get(foreignCcy)?.minorDigits ?? 2;
    const txn = toMinor(amount.trim(), digits);
    const rateStr = normalizeExchangeRateString(rate.trim());

    return txn > 0n ? minorToNumber(convertTxnToBaseMinor(txn, rateStr, digits, 2)) : null;
  } catch {
    return null;
  }
}

export interface BankingEntryFieldsProps {
  mode: BankingDrawerMode;
  data: BankingOverviewDto;
  form: BankingEntryForm;
  onChange: <K extends keyof BankingEntryForm>(key: K, value: BankingEntryForm[K]) => void;
}

export function BankingEntryFields({ mode, data, form, onChange }: BankingEntryFieldsProps) {
  const { t } = useTranslation(['banking', 'common']);
  const isVoucher = mode === 'expense' || mode === 'receipt';
  const targetCategory = mode === 'receipt' ? 'income' : 'expense';
  const offsetOptions = data.expenseAccounts
    .filter((a) => a.category === targetCategory)
    .map((a) => ({ value: a.code, label: `${a.name} (${a.code})` }));
  const bankOptions = data.bankAccounts.map((b) => {
    const ccy = b.currencyCode && b.currencyCode !== 'PKR' ? ` · ${b.currencyCode}` : '';

    return { value: b.code, label: `${b.name} (${b.code})${ccy}` };
  });
  const baseBankOptions = data.bankAccounts
    .filter((b) => !b.currencyCode || b.currencyCode === 'PKR')
    .map((b) => ({ value: b.code, label: `${b.name} (${b.code})` }));
  const fromCcy = bankCurrency(data, form.fromCode);
  const toCcy = bankCurrency(data, form.toCode);
  const isTransfer = mode === 'transfer';
  const isBaseForeignTransfer = isTransfer && fromCcy !== toCcy && (fromCcy === 'PKR' || toCcy === 'PKR');
  const isSameForeignTransfer = isTransfer && fromCcy !== 'PKR' && fromCcy === toCcy;
  const foreignCcy = fromCcy !== 'PKR' ? fromCcy : toCcy;
  const transferBasePreview = isBaseForeignTransfer && form.amount && form.exchangeRate
    ? previewTransferBase(form.amount, form.exchangeRate, foreignCcy)
    : null;
  const amountLabel = isBaseForeignTransfer || isSameForeignTransfer ? `Amount (${foreignCcy})` : t('banking:drawer.amountPkr');

  function codeSelect(key: 'fromCode' | 'toCode', label: string, options: typeof bankOptions) {
    return <Select label={label} value={form[key]} options={options} onChange={(v) => onChange(key, v)} />;
  }

  function partySelect(kind: 'customer' | 'supplier', label: string) {
    const isCustomer = kind === 'customer';
    const items = isCustomer ? data.customers : data.suppliers;

    return (
      <Select
        searchable
        clearable
        label={label}
        placeholder={isCustomer ? t('banking:drawer.searchCustomer') : t('banking:drawer.searchSupplier')}
        value={isCustomer ? form.customerId : form.supplierId}
        options={items.map((p) => ({ value: p.id, label: p.name }))}
        onChange={(v) => onChange(isCustomer ? 'customerId' : 'supplierId', v)}
      />
    );
  }

  return (
    <>
      <Input
        id="bank-entry-date"
        type="date"
        label={mode === 'pdc' ? t('banking:drawer.chequeDate') : t('common:fields.date')}
        value={form.entryDate}
        onChange={(e) => onChange('entryDate', e.target.value)}
        required
      />

      {mode === 'pdc' && (
        <>
          <Select
            label={t('banking:drawer.direction')}
            value={form.direction}
            options={[
              { value: 'PDCR', label: t('banking:drawer.directionReceived') },
              { value: 'PDCP', label: t('banking:drawer.directionGiven') },
            ]}
            onChange={(v) => onChange('direction', v as BankingEntryForm['direction'])}
          />
          {form.direction === 'PDCR' ? partySelect('customer', t('common:fields.customer')) : partySelect('supplier', t('common:fields.supplier'))}
          <div className="grid grid-cols-2 gap-3">
            <Input id="pdc-no" label={t('banking:drawer.chequeNumber')} value={form.chequeNumber} onChange={(e) => onChange('chequeNumber', e.target.value)} isMono required />
            <Input id="pdc-bank" label={t('banking:drawer.issuingBank')} value={form.issuingBank} onChange={(e) => onChange('issuingBank', e.target.value)} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input id="pdc-date" type="date" label={t('banking:drawer.depositDue')} value={form.depositDate} onChange={(e) => onChange('depositDate', e.target.value)} required />
            {codeSelect('fromCode', t('banking:drawer.bankAccount'), baseBankOptions)}
          </div>
        </>
      )}

      {isTransfer && (
        <>
          {codeSelect('fromCode', t('banking:drawer.transferFrom'), bankOptions)}
          {codeSelect('toCode', t('banking:drawer.transferTo'), bankOptions)}
          {isBaseForeignTransfer && (
            <div className="space-y-1.5">
              <Input
                id="bank-transfer-rate"
                label={`Exchange Rate (1 ${foreignCcy} = PKR, optional if saved)`}
                value={form.exchangeRate}
                onChange={(e) => onChange('exchangeRate', e.target.value)}
                placeholder="e.g. 280.0000"
                isMono
              />
              {transferBasePreview !== null && (
                <p className="font-mono-num text-xs text-emerald-700 dark:text-emerald-400">
                  PKR equivalent: {formatDisplayCurrency(transferBasePreview, 'PKR')}
                </p>
              )}
            </div>
          )}
          {isSameForeignTransfer && (
            <p className="rounded-lg bg-ui-bg-subtle px-3 py-2 text-xs text-ui-fg-subtle">
              Moves {foreignCcy} at the source bank&apos;s moving-average PKR carrying rate.
            </p>
          )}
          {isDualForeignTransfer(data, form) && (
            <p className="rounded-lg bg-ui-tag-red-bg px-3 py-2 text-xs text-ui-tag-red-text">
              Direct transfers between {fromCcy} and {toCcy} are not supported — route through a PKR bank account.
            </p>
          )}
        </>
      )}

      {isVoucher && (
        <>
          {codeSelect('fromCode', mode === 'receipt' ? t('banking:drawer.depositInto') : t('banking:drawer.payFrom'), baseBankOptions)}
          <Select
            searchable
            clearable
            label={mode === 'receipt' ? t('banking:drawer.incomeCategory') : t('banking:drawer.expenseCategory')}
            placeholder={t('banking:drawer.searchAccount')}
            value={form.offsetCode}
            options={offsetOptions}
            onChange={(v) => onChange('offsetCode', v)}
          />
        </>
      )}

      {mode === 'contra' && (
        <>
          {partySelect('customer', t('banking:drawer.contraCustomer'))}
          {partySelect('supplier', t('banking:drawer.contraSupplier'))}
        </>
      )}

      <Input id="bank-amt" label={amountLabel} value={form.amount} onChange={(e) => onChange('amount', e.target.value)} isMono required />

      {mode !== 'pdc' && (
        <Input
          id="bank-memo"
          label={t('banking:drawer.notes')}
          value={form.memo}
          onChange={(e) => onChange('memo', e.target.value)}
          required={isVoucher}
        />
      )}
    </>
  );
}
