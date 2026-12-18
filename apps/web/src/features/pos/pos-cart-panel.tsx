import { ScanBarcode, ShoppingCart } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatMinor, minorStringToBigInt, minorToNumber, toMinor } from '@tezaccount/shared';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import type { SearchPartyHit } from '../masters/masters-search.api';
import type { PriceListOptionDto } from '../masters/masters.types';
import { SettlementToggle } from '../sales/settlement-toggle';
import { PosCartCustomer, PosCartDiscount } from './pos-cart-fields';
import { resolveExactMinor, type PosCartLine } from './pos-cart-lines';
import { PosCartLines, PosCheckoutFooter } from './pos-checkout-footer';
import { isInvalidPosTender } from './pos-checkout-payload';
import { PosHandheldPayment, PosPaymentSection, type PosPaymentSectionProps } from './pos-payment-section';

export interface PosCartPanelProps extends Omit<PosPaymentSectionProps, 'currencyPrefix' | 'onSubmitShortcut'> {
  layout: 'workstation' | 'handheld'; hideItems?: boolean;
  cart: PosCartLine[]; cartSubtotal: number; cartDiscount: number; maxQtyById?: ReadonlyMap<string, number>;
  priceLists?: PriceListOptionDto[]; activePriceListName?: string | null;
  hasPendingRetry: boolean; pendingRetryIsCredit: boolean; hasPendingLineEdit?: boolean; isBusy: boolean;
  pricingState?: 'loading' | 'unavailable' | 'ready';
  onCustomerChange: (val: string, hit?: SearchPartyHit) => void;
  onChangeQty: (productId: string, delta: number) => void;
  onRemoveItem: (productId: string) => void;
  onCartEmptied: () => void;
  onCheckout: () => void;
}

/* Sits just above the 67px mobile bottom nav */
const HANDHELD_FOOTER_CLS = 'sticky bottom-[calc(67px+env(safe-area-inset-bottom))] z-10 bg-zinc-50 shadow-[0_-8px_16px_-12px_rgb(0_0_0/0.25)] dark:bg-zinc-900';
const FIELDSET_CLS = 'min-w-0 border-0 p-0 disabled:opacity-75';

export function PosCartPanel(props: PosCartPanelProps) {
  const { layout, cart, cartTotal, draft, isOffline, hasPendingRetry, isBusy, pricingState, onPatchDraft, onCheckout } = props;
  const { currencyPrefix } = useLocale();
  const { t } = useTranslation('pos');
  const isHandheld = layout === 'handheld';
  const isCredit = draft.saleType === 'credit';
  const invalidTender = isInvalidPosTender(draft.tendered);
  const trimmedTender = draft.tendered.trim();
  const totalMinor = resolveExactMinor(props.quoteTotalMinor, cartTotal);
  const tenderedMinor = !invalidTender && trimmedTender ? toMinor(trimmedTender) : 0n;
  const changeDue = !isCredit && !invalidTender && totalMinor > 0n && tenderedMinor > totalMinor ? minorToNumber(tenderedMinor - totalMinor) : 0;
  const fullPaidOnCredit = isCredit && !invalidTender && totalMinor > 0n && tenderedMinor >= totalMinor;
  const creditBlockedOffline = hasPendingRetry ? (props.pendingRetryIsCredit && isOffline) : (isCredit && isOffline);
  const paymentNeedsFix = invalidTender || fullPaidOnCredit || (isCredit && !props.isNamedCustomer);
  const waitingForPrices = !hasPendingRetry && pricingState && pricingState !== 'ready';
  const disableCheckout = isBusy || Boolean(waitingForPrices) || (cart.length === 0 && !hasPendingRetry) || creditBlockedOffline
    || (!hasPendingRetry && (paymentNeedsFix || (!isCredit && cart.length > 0 && totalMinor <= 0n) || Boolean(props.hasPendingLineEdit)));
  const locked = isBusy || hasPendingRetry;
  const saleLabel = isCredit ? t('cart.completeCreditSale') : t('cart.completeSale');

  function handleShortcutSubmit() {
    if (!disableCheckout) {
      onCheckout();
    }
  }

  function renderPaymentSection(onSubmitShortcut: () => void) {
    return <PosPaymentSection {...props} currencyPrefix={currencyPrefix} onSubmitShortcut={onSubmitShortcut} />;
  }

  return (
    <section data-pos-cart-layout={layout} className={`ui-card flex min-w-0 flex-col @container ${isHandheld ? '' : 'min-h-0'}`}>
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--ui-border-base)] px-4 py-2.5">
        <h2 className="flex items-center gap-2 text-[13px] font-medium text-[var(--ui-fg-base)]">
          <ShoppingCart className="size-4 text-[var(--ui-fg-muted)]" />
          <span>{t('cart.heading', { count: cart.length })}</span>
        </h2>

        {props.allowPosCreditSales !== false ? (
          <SettlementToggle
            value={isCredit ? 'later' : 'now'} nowLabel={t('settlement.cash')} laterLabel={t('settlement.credit')}
            ariaLabel={t('settlement.label')} disabled={locked}
            onChange={(next) => {
              if ((next === 'later') !== isCredit) {
                onPatchDraft(next === 'later' ? { saleType: 'credit', tendered: '' } : { saleType: 'paid' });
              }
            }}
          />
        ) : (
          <span className="font-mono-num text-sm font-bold text-[var(--ui-fg-base)]" dir="ltr">
            {props.quoteTotalMinor ? formatMinor(minorStringToBigInt(props.quoteTotalMinor), currencyPrefix) : formatDisplayCurrency(cartTotal, currencyPrefix)}
          </span>
        )}
      </header>

      <div className="shrink-0 border-b border-[var(--ui-border-base)] px-4 py-2.5">
        <fieldset disabled={locked} className={FIELDSET_CLS}>
          <PosCartCustomer {...props} isCredit={isCredit} showTopTill={!isCredit && props.bankAccounts.length > 0} currencyPrefix={currencyPrefix} />
        </fieldset>
      </div>

      <div data-pos-cart-body="true" className={`flex flex-col gap-3 px-4 py-3 ${isHandheld ? '' : 'min-h-0 flex-1 overflow-y-auto overscroll-contain'}`}>
        {hasPendingRetry && (
          <p role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            {t('cart.pendingRetryHint')}
          </p>
        )}

        {cart.length > 0 && (
          <fieldset disabled={locked} className={`space-y-3 ${FIELDSET_CLS}`}>
            {!props.hideItems && (
              <PosCartLines
                cart={cart} currencyPrefix={currencyPrefix} stacked={isHandheld} maxQtyById={props.maxQtyById}
                onChangeQty={props.onChangeQty} onRemoveItem={props.onRemoveItem} onEmptied={props.onCartEmptied}
              />
            )}
            <PosCartDiscount
              currencyPrefix={currencyPrefix} discountType={draft.discountType} discountValue={draft.discountValue} notes={draft.notes}
              cartSubtotal={props.cartSubtotal} cartDiscount={props.cartDiscount} onSubmitShortcut={handleShortcutSubmit} onPatchDraft={onPatchDraft}
            />
          </fieldset>
        )}

        {cart.length === 0 && (
          <div data-pos-empty-cart="true" className="flex flex-1 flex-col items-center justify-center gap-1.5 py-8 text-center text-[var(--ui-fg-muted)]">
            <ScanBarcode className="size-6 stroke-[1.5]" />
            <p className="text-xs font-medium">{t('cart.emptyHint')}</p>
          </div>
        )}
      </div>

      <footer className={`shrink-0 space-y-2.5 rounded-b-lg border-t border-[var(--ui-border-base)] p-3.5 ${isHandheld ? HANDHELD_FOOTER_CLS : 'bg-[var(--ui-bg-subtle)]'}`}>
        {isHandheld ? (
          <PosHandheldPayment
            draft={draft} currencyPrefix={currencyPrefix} disabled={locked} renderSection={renderPaymentSection}
            needsAttention={creditBlockedOffline || (!hasPendingRetry && paymentNeedsFix)}
          />
        ) : (
          <fieldset disabled={locked} className={FIELDSET_CLS}>
            {renderPaymentSection(handleShortcutSubmit)}
          </fieldset>
        )}

        {waitingForPrices && (
          <p role="status" className="text-xs text-amber-800 dark:text-amber-300">
            {pricingState === 'loading' ? t('cart.checkingPrices') : t('cart.pricesUnavailable')}
          </p>
        )}

        <PosCheckoutFooter
          submitLabel={hasPendingRetry ? t('cart.retryPreviousSale') : saleLabel} cartTotal={cartTotal} cartTotalMinor={props.quoteTotalMinor}
          changeDue={changeDue} currencyPrefix={currencyPrefix} isOfflineQueue={isOffline && !isCredit && !hasPendingRetry}
          isBusy={isBusy} disabled={disableCheckout} onCheckout={onCheckout}
        />
      </footer>
    </section>
  );
}
