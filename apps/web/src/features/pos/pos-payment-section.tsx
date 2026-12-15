import { useState, type ChangeEvent, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { minorToDecimalString, minorToNumber, toMinor } from '@tezaccount/shared';
import { formatDisplayCurrency } from '../../app/format-currency';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { CreditLimitBanner } from '../sales/invoice-header-card';
import { resolveExactMinor } from './pos-cart-lines';
import type { PosCheckoutDraft } from './pos-cart-storage';
import { isInvalidPosTender, parsePosTendered } from './pos-checkout-payload';
import { submitOnEnterKeyDown } from './pos-keyboard-utils';

export const PAYMENT_MODE_KEYS: Record<string, ParseKeys<'pos'>> = {
  cash: 'cart.payment.cash',
  card: 'cart.payment.card',
  online_wallet: 'cart.payment.online_wallet',
  credit: 'cart.payment.credit',
};

export interface PosPaymentSectionProps {
  draft: PosCheckoutDraft; activeBankCode: string; bankAccounts: Array<{ code: string; name: string }>;
  cartTotal: number; quoteTotalMinor?: string; allowPosCreditSales?: boolean;
  isNamedCustomer: boolean; isOffline: boolean;
  openBalance?: number; openBalanceMinor?: string; creditLimit: number; creditLimitMinor?: string;
  blockZeroCreditLimit?: boolean; overrideCreditLimit: boolean; currencyPrefix: string;
  tenderInputRef?: RefObject<HTMLInputElement | null>;
  onSubmitShortcut?: () => void;
  onPatchDraft: (patch: Partial<PosCheckoutDraft>) => void;
  onOverrideCreditLimitChange: (val: boolean) => void;
}

export interface PosHandheldPaymentProps {
  draft: PosCheckoutDraft; currencyPrefix: string; needsAttention: boolean; disabled: boolean;
  renderSection: (onDone: () => void) => ReactNode;
}

const AMBER_ALERT_CLS = 'rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300';
const SUMMARY_CLS = 'flex w-full cursor-pointer items-center gap-3 rounded-lg border bg-white px-3 py-2 text-start disabled:cursor-default disabled:opacity-75 dark:bg-zinc-900';

function creditExposure(p: PosPaymentSectionProps, totalMinor: bigint, paidNowMinor: bigint) {
  const onCreditMinor = totalMinor > paidNowMinor ? totalMinor - paidNowMinor : 0n;
  const projectedExposureMinor = resolveExactMinor(p.openBalanceMinor, p.openBalance) + onCreditMinor;
  const creditLimitMinor = resolveExactMinor(p.creditLimitMinor, p.creditLimit);
  const overPositiveLimit = creditLimitMinor > 0n && projectedExposureMinor > creditLimitMinor;
  const blockedAtZero = creditLimitMinor <= 0n && Boolean(p.blockZeroCreditLimit) && projectedExposureMinor > 0n;

  return { onCreditMinor, projectedExposure: minorToNumber(projectedExposureMinor), overLimit: onCreditMinor > 0n && (overPositiveLimit || blockedAtZero) };
}

export function PosPaymentSection(props: PosPaymentSectionProps) {
  const { draft, bankAccounts, cartTotal, isNamedCustomer, isOffline, currencyPrefix, tenderInputRef, onSubmitShortcut, onPatchDraft } = props;
  const { t } = useTranslation('pos');
  const invalidTender = isInvalidPosTender(draft.tendered);
  const trimmedTender = draft.tendered.trim();
  const totalMinor = resolveExactMinor(props.quoteTotalMinor, cartTotal);
  const paidNowMinor = !invalidTender && trimmedTender ? toMinor(trimmedTender) : 0n;
  const isCredit = draft.saleType === 'credit';
  const fullPaidOnCredit = isCredit && !invalidTender && totalMinor > 0n && paidNowMinor >= totalMinor;
  const showsCreditDue = isCredit && isNamedCustomer && !invalidTender && !fullPaidOnCredit;
  const hasPartialDeposit = showsCreditDue && paidNowMinor > 0n;
  const exposure = creditExposure(props, totalMinor, paidNowMinor);
  const baseModes = [
    { value: 'cash', label: t('cart.payment.cash') },
    { value: 'card', label: t('cart.payment.card') },
    { value: 'online_wallet', label: t('cart.payment.online_wallet') },
  ];
  const onTenderKeyDown = (e: KeyboardEvent<HTMLInputElement>) => submitOnEnterKeyDown(e, onSubmitShortcut);
  const onTenderChange = (e: ChangeEvent<HTMLInputElement>) => onPatchDraft({ tendered: e.target.value });
  const modeSelect = (label: string) => (
    <Select label={label} value={draft.paymentMode} onChange={(val) => onPatchDraft({ paymentMode: val })} options={baseModes} />
  );

  return (
    <div className="space-y-2.5 pt-1">
      {isCredit ? (
        <Input
          ref={tenderInputRef} label={t('cart.paidNowOptional')} isMono value={draft.tendered}
          onKeyDown={onTenderKeyDown} onChange={onTenderChange} placeholder="0"
        />
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {modeSelect(t('cart.paymentMethod'))}
          <Input
            ref={tenderInputRef} label={t('cart.amountReceived')} isMono value={draft.tendered}
            onKeyDown={onTenderKeyDown} onChange={onTenderChange} placeholder={totalMinor > 0n ? minorToDecimalString(totalMinor) : '0'}
          />
        </div>
      )}

      {isCredit && !isNamedCustomer && <p role="alert" className={AMBER_ALERT_CLS}>{t('cart.creditCustomerRequired')}</p>}

      {props.allowPosCreditSales !== false && isOffline && isNamedCustomer && !isCredit && (
        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{t('cart.creditOfflineHint')}</p>
      )}

      {isOffline && isCredit && <p role="alert" className={AMBER_ALERT_CLS}>{t('cart.creditOfflineBlockedBanner')}</p>}

      {invalidTender && (
        <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-800 dark:text-rose-300">
          {t('cart.invalidAmountHint')}
        </p>
      )}

      {fullPaidOnCredit && <p role="alert" className={AMBER_ALERT_CLS}>{t('cart.creditFullAmountHint')}</p>}

      {showsCreditDue && cartTotal > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/20 bg-amber-50/70 px-3 py-2 text-xs dark:border-amber-500/30 dark:bg-amber-500/10">
          <span className="font-medium text-amber-900 dark:text-amber-200">{t('cart.addingToCredit')}</span>
          <span className="font-mono-num font-semibold text-amber-900 dark:text-amber-200" dir="ltr">
            {formatDisplayCurrency(minorToNumber(exposure.onCreditMinor), currencyPrefix)}
          </span>
        </div>
      )}

      {hasPartialDeposit && (
        <div className="grid grid-cols-2 gap-3">
          {modeSelect(t('cart.receivedVia'))}
          {bankAccounts.length > 0 && (
            <Select
              label={t('cart.tillAccount')} value={props.activeBankCode} onChange={(val) => onPatchDraft({ bankAccountCode: val })}
              options={bankAccounts.map((b) => ({ value: b.code, label: b.name }))}
            />
          )}
        </div>
      )}

      {showsCreditDue && exposure.overLimit && (
        <CreditLimitBanner
          projectedExposure={exposure.projectedExposure} creditLimit={props.creditLimit} currencyPrefix={currencyPrefix}
          override={props.overrideCreditLimit} onChangeOverride={props.onOverrideCreditLimitChange}
        />
      )}
    </div>
  );
}

export function PosHandheldPayment({ draft, currencyPrefix, needsAttention, disabled, renderSection }: PosHandheldPaymentProps) {
  const { t } = useTranslation('pos');
  const [isOpen, setIsOpen] = useState(false);
  const isCredit = draft.saleType === 'credit';
  const modeKey: ParseKeys<'pos'> = isCredit ? 'cart.payment.credit' : (PAYMENT_MODE_KEYS[draft.paymentMode] ?? 'cart.payment.cash');
  const hasAmount = draft.tendered.trim() !== '' && !isInvalidPosTender(draft.tendered);
  const amountText = hasAmount ? formatDisplayCurrency(parsePosTendered(draft.tendered), currencyPrefix) : t('cart.exactAmount');
  const tone = needsAttention ? 'border-amber-500/60 dark:border-amber-500/50' : 'border-zinc-950/10 dark:border-white/10';

  return (
    <>
      <button
        type="button" data-pos-payment-summary="true" data-attention={needsAttention || undefined} disabled={disabled}
        onClick={() => setIsOpen(true)} className={`${SUMMARY_CLS} ${tone}`}
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">{t('cart.paymentHeading')}</span>
          <span className="block truncate text-sm font-medium text-zinc-950 dark:text-white">{t(modeKey)}</span>
        </span>
        <span className="font-mono-num text-sm text-zinc-700 dark:text-zinc-300" dir="ltr">{isCredit && !hasAmount ? null : amountText}</span>
        <ChevronRight className="size-4 shrink-0 text-zinc-400 rtl:rotate-180" />
      </button>

      <SheetDialog isOpen={isOpen} title={t('cart.paymentHeading')} size="md" onClose={() => setIsOpen(false)}>
        <div data-pos-payment-sheet="true" className="space-y-4">
          {renderSection(() => setIsOpen(false))}
          <Button className="w-full" data-pos-payment-done="true" onClick={() => setIsOpen(false)}>
            {t('cart.paymentDone')}
          </Button>
        </div>
      </SheetDialog>
    </>
  );
}
