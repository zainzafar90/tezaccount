import type { KeyboardEvent, RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { minorToDecimalString, minorToNumber, toMinor } from '@tezaccount/shared';
import { formatDisplayCurrency } from '../../app/format-currency';
import { Badge } from '../../components/ui/badge';
import { Input } from '../../components/ui/input';
import { Money } from '../../components/ui/money';
import { Select } from '../../components/ui/select';
import { CreditLimitBanner } from '../sales/invoice-header-card';
import { resolveExactMinor } from './pos-cart-lines';
import type { PosCheckoutDraft } from './pos-cart-storage';
import { isInvalidPosTender } from './pos-checkout-payload';

export interface PosCustomerCreditBadgeProps {
  openBalance?: number;
  openBalanceMinor?: string;
  creditLimit: number;
  creditLimitMinor?: string;
  currencyPrefix: string;
}

export function PosCustomerCreditBadge({ openBalance, creditLimit, currencyPrefix }: PosCustomerCreditBadgeProps) {
  const { t } = useTranslation('pos');

  if (openBalance === undefined && creditLimit <= 0) {
    return null;
  }

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
      {openBalance !== undefined && (
        <span className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400">
          <span>{t('cart.balance')}</span>
          <Money amount={openBalance} prefix={currencyPrefix} mode="party" />
        </span>
      )}
      {creditLimit > 0 && (
        <Badge color="sky">
          {t('cart.limit')} <span dir="ltr">{formatDisplayCurrency(creditLimit, currencyPrefix)}</span>
        </Badge>
      )}
    </div>
  );
}

export interface PosPaymentSectionProps {
  draft: PosCheckoutDraft;
  activeBankCode: string;
  bankAccounts: Array<{ code: string; name: string }>;
  cartTotal: number;
  quoteTotalMinor?: string;
  allowPosCreditSales?: boolean;
  isNamedCustomer: boolean;
  isOffline: boolean;
  openBalance?: number;
  openBalanceMinor?: string;
  creditLimit: number;
  creditLimitMinor?: string;
  blockZeroCreditLimit?: boolean;
  overrideCreditLimit: boolean;
  currencyPrefix: string;
  tenderInputRef?: RefObject<HTMLInputElement | null>;
  onSubmitShortcut?: () => void;
  onPatchDraft: (patch: Partial<PosCheckoutDraft>) => void;
  onOverrideCreditLimitChange: (val: boolean) => void;
}

export function PosPaymentSection({
  draft, activeBankCode, bankAccounts, cartTotal, quoteTotalMinor, allowPosCreditSales = true, isNamedCustomer, isOffline,
  openBalance, openBalanceMinor, creditLimit, creditLimitMinor: creditLimitMinorStr, blockZeroCreditLimit = false,
  overrideCreditLimit, currencyPrefix, tenderInputRef, onSubmitShortcut, onPatchDraft, onOverrideCreditLimitChange,
}: PosPaymentSectionProps) {
  const { t } = useTranslation('pos');
  const invalidTender = isInvalidPosTender(draft.tendered);
  const trimmedTender = draft.tendered.trim();
  const totalMinor = resolveExactMinor(quoteTotalMinor, cartTotal);
  const paidNowMinor = !invalidTender && trimmedTender ? toMinor(trimmedTender) : 0n;
  const isCredit = draft.saleType === 'credit';
  const onCreditMinor = totalMinor > paidNowMinor ? totalMinor - paidNowMinor : 0n;
  const onCreditAmount = minorToNumber(onCreditMinor);
  const fullPaidOnCredit = isCredit && !invalidTender && totalMinor > 0n && paidNowMinor >= totalMinor;
  const hasPartialDeposit = isCredit && isNamedCustomer && !invalidTender && paidNowMinor > 0n && !fullPaidOnCredit;
  const projectedExposureMinor = resolveExactMinor(openBalanceMinor, openBalance) + onCreditMinor;
  const creditLimitMinor = resolveExactMinor(creditLimitMinorStr, creditLimit);
  const projectedExposure = minorToNumber(projectedExposureMinor);
  const creditOverPositiveLimit = creditLimitMinor > 0n && projectedExposureMinor > creditLimitMinor;
  const creditBlockedAtZero = creditLimitMinor <= 0n && blockZeroCreditLimit && projectedExposureMinor > 0n;
  const creditLimitExceeded =
    isCredit && isNamedCustomer && !invalidTender && !fullPaidOnCredit && onCreditMinor > 0n && (creditOverPositiveLimit || creditBlockedAtZero);

  const baseModes = [
    { value: 'cash', label: t('cart.payment.cash') },
    { value: 'card', label: t('cart.payment.card') },
    { value: 'online_wallet', label: t('cart.payment.online_wallet') },
  ];

  function handleTenderKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing || e.keyCode === 229 || e.nativeEvent.keyCode === 229) {
      return;
    }

    if (e.key === 'Enter' && onSubmitShortcut) {
      e.preventDefault();
      onSubmitShortcut();
    }
  }

  return (
    <div className="space-y-2.5 pt-1">
      {isCredit ? (
        <Input
          ref={tenderInputRef}
          label={t('cart.paidNowOptional')}
          isMono
          value={draft.tendered}
          onKeyDown={handleTenderKeyDown}
          onChange={(e) => onPatchDraft({ tendered: e.target.value })}
          placeholder="0"
        />
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <Select
            label={t('cart.paymentMethod')}
            value={draft.paymentMode}
            onChange={(val) => onPatchDraft({ paymentMode: val })}
            options={baseModes}
          />
          <Input
            ref={tenderInputRef}
            label={t('cart.amountReceived')}
            isMono
            value={draft.tendered}
            onKeyDown={handleTenderKeyDown}
            onChange={(e) => onPatchDraft({ tendered: e.target.value })}
            placeholder={totalMinor > 0n ? minorToDecimalString(totalMinor) : '0'}
          />
        </div>
      )}

      {isCredit && !isNamedCustomer && (
        <p role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          {t('cart.creditCustomerRequired')}
        </p>
      )}

      {allowPosCreditSales && isOffline && isNamedCustomer && !isCredit && (
        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{t('cart.creditOfflineHint')}</p>
      )}

      {isOffline && isCredit && (
        <p role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          {t('cart.creditOfflineBlockedBanner')}
        </p>
      )}

      {invalidTender && (
        <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-800 dark:text-rose-300">
          {t('cart.invalidAmountHint')}
        </p>
      )}

      {isCredit && fullPaidOnCredit && (
        <p role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          {t('cart.creditFullAmountHint')}
        </p>
      )}

      {isCredit && isNamedCustomer && !invalidTender && !fullPaidOnCredit && cartTotal > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/20 bg-amber-50/70 px-3 py-2 text-xs dark:border-amber-500/30 dark:bg-amber-500/10">
          <span className="font-medium text-amber-900 dark:text-amber-200">{t('cart.addingToCredit')}</span>
          <span className="font-mono-num font-semibold text-amber-900 dark:text-amber-200" dir="ltr">
            {formatDisplayCurrency(onCreditAmount, currencyPrefix)}
          </span>
        </div>
      )}

      {hasPartialDeposit && (
        <div className="grid grid-cols-2 gap-3">
          <Select
            label={t('cart.receivedVia')}
            value={draft.paymentMode}
            onChange={(val) => onPatchDraft({ paymentMode: val })}
            options={baseModes}
          />
          {bankAccounts.length > 0 && (
            <Select
              label={t('cart.tillAccount')}
              value={activeBankCode}
              onChange={(val) => onPatchDraft({ bankAccountCode: val })}
              options={bankAccounts.map((b) => ({ value: b.code, label: b.name }))}
            />
          )}
        </div>
      )}

      {creditLimitExceeded && (
        <CreditLimitBanner
          projectedExposure={projectedExposure}
          creditLimit={creditLimit}
          currencyPrefix={currencyPrefix}
          override={overrideCreditLimit}
          onChangeOverride={onOverrideCreditLimitChange}
        />
      )}
    </div>
  );
}
