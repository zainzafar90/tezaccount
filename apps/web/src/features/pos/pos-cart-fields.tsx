import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { AsyncEntityCombobox } from '../../components/ui/async-entity-combobox';
import { Badge } from '../../components/ui/badge';
import type { ComboboxOption } from '../../components/ui/combobox';
import { Input } from '../../components/ui/input';
import { Money } from '../../components/ui/money';
import { Select } from '../../components/ui/select';
import type { SearchPartyHit } from '../masters/masters-search.api';
import type { PriceListOptionDto } from '../masters/masters.types';
import type { PosCheckoutDraft } from './pos-cart-storage';
import { parsePosDiscountInput } from './pos-cart-totals';
import { submitOnEnterKeyDown } from './pos-keyboard-utils';

export interface PosCartCustomerProps {
  draft: PosCheckoutDraft; activeBankCode: string; bankAccounts: Array<{ code: string; name: string }>;
  priceLists?: PriceListOptionDto[]; activePriceListName?: string | null;
  isCredit: boolean; showTopTill: boolean; isNamedCustomer: boolean;
  openBalance?: number; creditLimit: number; currencyPrefix: string;
  onCustomerChange: (val: string, hit?: SearchPartyHit) => void;
  onPatchDraft: (patch: Partial<PosCheckoutDraft>) => void;
}

export interface PosCartDiscountProps {
  currencyPrefix: string; discountType: 'amount' | 'pct'; discountValue: string; notes: string;
  cartSubtotal: number; cartDiscount: number;
  onSubmitShortcut?: () => void; onPatchDraft: (patch: Partial<PosCheckoutDraft>) => void;
}

const PILL_CLS = 'inline-flex h-6 min-w-7 cursor-pointer items-center justify-center rounded-md px-2 text-[11px] font-semibold transition-colors';
const ACTIVE_PILL_CLS = `${PILL_CLS} bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200`;
const IDLE_PILL_CLS = `${PILL_CLS} text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white`;

const mapCustomerOption = (c: SearchPartyHit): ComboboxOption => ({
  value: c.id, label: c.businessName, description: c.accountNumber, keywords: `${c.accountNumber} ${c.phone}`,
});

function PosCustomerCreditBadge({ openBalance, creditLimit, currencyPrefix }: Pick<PosCartCustomerProps, 'openBalance' | 'creditLimit' | 'currencyPrefix'>) {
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

export function PosCartCustomer(props: PosCartCustomerProps) {
  const { draft, activeBankCode, bankAccounts, priceLists = [], activePriceListName, isCredit, showTopTill, onPatchDraft } = props;
  const { t } = useTranslation('pos');
  const customerFallback = draft.customerId && draft.customerName ? { value: draft.customerId, label: draft.customerName } : undefined;
  const priceTierOptions = [
    { value: '', label: t('cart.priceTierAuto') },
    { value: 'standard', label: t('cart.priceTierStandard') },
    ...priceLists.map((pl) => ({ value: pl.id, label: pl.name })),
  ];

  return (
    <div className="space-y-2">
      <div className={showTopTill ? 'grid grid-cols-1 gap-2 @[19rem]:grid-cols-2' : 'grid grid-cols-1 gap-2'}>
        <div className="relative min-w-0">
          <AsyncEntityCombobox<SearchPartyHit>
            id="pos-customer-input" label={isCredit ? t('cart.customerRequired') : t('cart.customer')} entityType="customers"
            value={draft.customerId} fallbackOption={customerFallback} placeholder={t('cart.walkInPlaceholder')}
            mapOption={mapCustomerOption} onSelect={(val, hit) => props.onCustomerChange(val, hit)}
          />
          {props.isNamedCustomer && <PosCustomerCreditBadge openBalance={props.openBalance} creditLimit={props.creditLimit} currencyPrefix={props.currencyPrefix} />}
        </div>

        {showTopTill && (
          <Select
            label={t('cart.tillAccount')} value={activeBankCode} onChange={(val) => onPatchDraft({ bankAccountCode: val })}
            options={bankAccounts.map((b) => ({ value: b.code, label: b.name }))}
          />
        )}
      </div>

      {priceLists.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="pos-price-tier-select" className="block text-sm font-medium text-ui-fg-base">
              {t('cart.priceTier')}
            </label>
            {!draft.priceListId && activePriceListName && <Badge color="emerald">{activePriceListName}</Badge>}
          </div>
          <Select
            id="pos-price-tier-select" ariaLabel={t('cart.priceTier')} value={draft.priceListId} options={priceTierOptions}
            onChange={(val) => onPatchDraft({ priceListId: val })}
          />
        </div>
      )}
    </div>
  );
}

export function PosCartDiscount(props: PosCartDiscountProps) {
  const { currencyPrefix, discountType, cartDiscount, onSubmitShortcut, onPatchDraft } = props;
  const { t } = useTranslation('pos');
  const isInvalidDiscount = !parsePosDiscountInput(discountType, props.discountValue).valid;

  return (
    <div className="space-y-1.5 border-t border-[var(--ui-border-base)] pt-2.5 first:border-t-0 first:pt-0">
      <div className="flex items-center justify-between gap-2">
        <span className="shrink-0 whitespace-nowrap text-xs font-medium text-[var(--ui-fg-subtle)]">
          {t('cart.discount')}
        </span>
        <div className="flex shrink-0 items-center gap-1.5">
          <div className="inline-flex rounded-md border border-[var(--ui-border-base)] bg-[var(--ui-bg-subtle)] p-0.5">
            <button type="button" onClick={() => onPatchDraft({ discountType: 'amount' })} className={discountType === 'amount' ? ACTIVE_PILL_CLS : IDLE_PILL_CLS}>
              {currencyPrefix.trim() || 'PKR'}
            </button>
            <button type="button" onClick={() => onPatchDraft({ discountType: 'pct' })} className={discountType === 'pct' ? ACTIVE_PILL_CLS : IDLE_PILL_CLS}>
              %
            </button>
          </div>
          <div className="w-24 shrink-0">
            <Input
              aria-label={t('cart.discount')} aria-invalid={isInvalidDiscount} type="number" min="0"
              max={discountType === 'pct' ? '100' : undefined} step={discountType === 'pct' ? 'any' : '0.01'} isMono placeholder="0"
              value={props.discountValue} onKeyDown={(e) => submitOnEnterKeyDown(e, onSubmitShortcut)}
              onChange={(e) => onPatchDraft({ discountValue: e.target.value })}
              className={isInvalidDiscount ? 'h-7 border-rose-500 text-end text-xs' : 'h-7 text-end text-xs'}
            />
          </div>
        </div>
      </div>

      {cartDiscount > 0 && (
        <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
          <span>{t('cart.subtotalDiscount', { subtotal: formatDisplayCurrency(props.cartSubtotal, currencyPrefix) })}</span>
          <span className="font-mono-num text-emerald-700 dark:text-emerald-400" dir="ltr">
            -{formatDisplayCurrency(cartDiscount, currencyPrefix)}
          </span>
        </div>
      )}

      <Input
        aria-label={t('cart.notes')} placeholder={t('cart.notesPlaceholder')} value={props.notes} className="h-7 text-xs"
        onKeyDown={(e) => submitOnEnterKeyDown(e, onSubmitShortcut)} onChange={(e) => onPatchDraft({ notes: e.target.value })}
      />
    </div>
  );
}
