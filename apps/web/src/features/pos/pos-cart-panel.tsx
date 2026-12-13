import type { RefObject } from 'react';
import { ScanBarcode } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../app/locale-context';
import type { SearchPartyHit } from '../masters/masters-search.api';
import type { PriceListOptionDto } from '../masters/masters.types';
import { PosCartCustomer } from './pos-cart-customer';
import { PosCartHeader } from './pos-cart-header';
import { PosCartDiscount } from './pos-cart-discount';
import type { PosCheckoutDraft } from './pos-cart-storage';
import { PosCartLines, PosCheckoutFooter } from './pos-checkout-footer';
import { isInvalidPosTender, parsePosTendered } from './pos-checkout-payload';
import { PosHandheldPayment } from './pos-handheld-payment';
import { PosPaymentSection } from './pos-payment-section';

export interface PosCartLine {
  productId: string;
  name: string;
  code?: string;
  unitPrice: number;
  unitPriceMinor?: string;
  rateOverrideMinor?: string;
  defaultDiscountBps?: number;
  qty: number;
}

export interface PosCartPanelProps {
  layout: 'workstation' | 'handheld';
  showLines?: boolean;
  cart: PosCartLine[];
  cartSubtotal: number;
  cartDiscount: number;
  cartTotal: number;
  draft: PosCheckoutDraft;
  activeBankCode: string;
  bankAccounts: Array<{ code: string; name: string }>;
  priceLists?: PriceListOptionDto[];
  activePriceListName?: string | null;
  allowPosCreditSales?: boolean;
  isNamedCustomer: boolean;
  isOffline: boolean;
  openBalance?: number;
  creditLimit: number;
  blockZeroCreditLimit?: boolean;
  overrideCreditLimit: boolean;
  hasPendingRetry: boolean;
  pendingRetryIsCredit: boolean;
  isBusy: boolean;
  pricingState?: 'loading' | 'unavailable' | 'ready';
  tenderInputRef?: RefObject<HTMLInputElement | null>;
  onCustomerChange: (val: string, hit?: SearchPartyHit) => void;
  onPatchDraft: (patch: Partial<PosCheckoutDraft>) => void;
  onOverrideCreditLimitChange: (val: boolean) => void;
  onChangeQty: (productId: string, delta: number) => void;
  onRemoveItem: (productId: string) => void;
  onCartEmptied: () => void;
  onCheckout: () => void;
}

/* Sits just above the 67px mobile bottom nav */
const HANDHELD_FOOTER_CLS = 'sticky bottom-[calc(67px+env(safe-area-inset-bottom))] z-10 bg-ui-bg-subtle shadow-[0_-8px_16px_-12px_rgb(0_0_0/0.25)]';

export function PosCartPanel(props: PosCartPanelProps) {
  const {
    layout, showLines = true, cart, cartSubtotal, cartDiscount, cartTotal, draft, activeBankCode, bankAccounts, priceLists, activePriceListName,
    allowPosCreditSales = true, isNamedCustomer, isOffline, openBalance, creditLimit, blockZeroCreditLimit, overrideCreditLimit,
    hasPendingRetry, pendingRetryIsCredit, isBusy, tenderInputRef,
    onCustomerChange, onPatchDraft, onOverrideCreditLimitChange, onChangeQty, onRemoveItem, onCartEmptied, onCheckout,
  } = props;
  const { currencyPrefix } = useLocale();
  const { t } = useTranslation('pos');
  const isHandheld = layout === 'handheld';
  const isCredit = draft.saleType === 'credit';
  const showTopTill = !isCredit && bankAccounts.length > 0;
  const invalidTender = isInvalidPosTender(draft.tendered);
  const paidNow = parsePosTendered(draft.tendered);
  const changeDue = !isCredit && !invalidTender && cartTotal > 0 && paidNow > cartTotal ? paidNow - cartTotal : 0;
  const fullPaidOnCredit = isCredit && !invalidTender && cartTotal > 0 && paidNow >= cartTotal;
  const creditBlockedOffline = hasPendingRetry ? (pendingRetryIsCredit && isOffline) : (isCredit && isOffline);
  const creditNeedsCustomer = isCredit && !isNamedCustomer;
  const waitingForPrices = !hasPendingRetry && props.pricingState && props.pricingState !== 'ready';
  const disableCheckout = isBusy
    || Boolean(waitingForPrices)
    || (cart.length === 0 && !hasPendingRetry)
    || creditBlockedOffline
    || (!hasPendingRetry && (invalidTender || fullPaidOnCredit || creditNeedsCustomer));
  let submitLabel = isCredit ? t('cart.completeCreditSale') : t('cart.completeSale');

  if (hasPendingRetry) {
    submitLabel = t('cart.retryPreviousSale');
  }

  function handleShortcutSubmit() {
    if (!disableCheckout) {
      onCheckout();
    }
  }

  function renderPaymentSection(onSubmitShortcut: () => void) {
    return (
      <PosPaymentSection
        draft={draft} activeBankCode={activeBankCode} bankAccounts={bankAccounts} cartTotal={cartTotal}
        allowPosCreditSales={allowPosCreditSales} isNamedCustomer={isNamedCustomer} isOffline={isOffline}
        openBalance={openBalance} creditLimit={creditLimit} blockZeroCreditLimit={blockZeroCreditLimit}
        overrideCreditLimit={overrideCreditLimit} currencyPrefix={currencyPrefix} tenderInputRef={tenderInputRef}
        onSubmitShortcut={onSubmitShortcut} onPatchDraft={onPatchDraft}
        onOverrideCreditLimitChange={onOverrideCreditLimitChange}
      />
    );
  }

  return (
    <section
      data-pos-cart-layout={layout}
      className={`flex min-w-0 flex-col rounded-lg bg-ui-bg-base shadow-elevation-card-rest shadow-2xs @container ${isHandheld ? '' : 'min-h-0'}`}
    >
      <PosCartHeader
        count={cart.length} isCredit={isCredit} cartTotal={cartTotal} currencyPrefix={currencyPrefix}
        allowPosCreditSales={allowPosCreditSales} disabled={hasPendingRetry} onPatchDraft={onPatchDraft}
      />

      <div className="shrink-0 border-b border-ui-border-base px-4 py-2.5">
        <fieldset disabled={hasPendingRetry} className="min-w-0 border-0 p-0 disabled:opacity-75">
          <PosCartCustomer
            draft={draft} activeBankCode={activeBankCode} bankAccounts={bankAccounts}
            priceLists={priceLists} activePriceListName={activePriceListName}
            isCredit={isCredit} showTopTill={showTopTill} isNamedCustomer={isNamedCustomer}
            openBalance={openBalance} creditLimit={creditLimit} currencyPrefix={currencyPrefix}
            onCustomerChange={onCustomerChange} onPatchDraft={onPatchDraft}
          />
        </fieldset>
      </div>

      <div
        data-pos-cart-body="true"
        className={`flex flex-col gap-3 px-4 py-3 ${isHandheld ? '' : 'min-h-0 flex-1 overflow-y-auto overscroll-contain'}`}
      >
        {hasPendingRetry && (
          <p role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            {t('cart.pendingRetryHint')}
          </p>
        )}

        {cart.length > 0 && (
          <fieldset disabled={hasPendingRetry} className="min-w-0 space-y-3 border-0 p-0 disabled:opacity-75">
            {showLines && (
              <PosCartLines
                cart={cart} currencyPrefix={currencyPrefix}
                onChangeQty={onChangeQty} onRemoveItem={onRemoveItem} onEmptied={onCartEmptied} stacked={isHandheld}
              />
            )}
            <PosCartDiscount
              currencyPrefix={currencyPrefix} discountType={draft.discountType} discountValue={draft.discountValue}
              notes={draft.notes} cartSubtotal={cartSubtotal} cartDiscount={cartDiscount}
              onSubmitShortcut={handleShortcutSubmit}
              onTypeChange={(val) => onPatchDraft({ discountType: val })}
              onValueChange={(val) => onPatchDraft({ discountValue: val })}
              onNotesChange={(val) => onPatchDraft({ notes: val })}
            />
          </fieldset>
        )}

        {cart.length === 0 && (
          <div data-pos-empty-cart="true" className="flex flex-1 flex-col items-center justify-center gap-1.5 py-8 text-center text-ui-fg-muted">
            <ScanBarcode className="size-6 stroke-[1.5]" />
            <p className="text-xs font-medium">{t('cart.emptyHint')}</p>
          </div>
        )}
      </div>

      <footer className={`shrink-0 space-y-2.5 rounded-b-lg border-t border-ui-border-base p-3.5 ${isHandheld ? HANDHELD_FOOTER_CLS : 'bg-ui-bg-subtle'}`}>
        {isHandheld ? (
          <PosHandheldPayment
            draft={draft} currencyPrefix={currencyPrefix} disabled={hasPendingRetry}
            needsAttention={creditBlockedOffline || (!hasPendingRetry && (invalidTender || fullPaidOnCredit || creditNeedsCustomer))}
            renderSection={renderPaymentSection}
          />
        ) : (
          <fieldset disabled={hasPendingRetry} className="min-w-0 border-0 p-0 disabled:opacity-75">
            {renderPaymentSection(handleShortcutSubmit)}
          </fieldset>
        )}

        {waitingForPrices && (
          <p role="status" className="text-xs text-amber-800 dark:text-amber-300">
            {props.pricingState === 'loading' ? t('cart.checkingPrices') : t('cart.pricesUnavailable')}
          </p>
        )}

        <PosCheckoutFooter
          submitLabel={submitLabel} cartTotal={cartTotal} changeDue={changeDue} currencyPrefix={currencyPrefix}
          isOfflineQueue={isOffline && !isCredit && !hasPendingRetry}
          isBusy={isBusy} disabled={disableCheckout} onCheckout={onCheckout}
        />
      </footer>
    </section>
  );
}
