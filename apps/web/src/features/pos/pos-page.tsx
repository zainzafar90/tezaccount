import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useLocale } from '../../app/locale-context';
import { useActiveBranch } from '../../app/use-active-branch';
import { useMediaQuery, WORKSTATION_MEDIA_QUERY } from '../../app/use-media-query';
import { useActiveBankAccounts } from '../accounting/accounts.queries';
import { canEditSalePrice, workspaceScope } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import type { KhataOverviewResponse } from '../khata/khata.types';
import { usePriceListOptions } from '../inventory/price-lists.queries';
import { useSmartSettings } from '../settings/smart-settings.queries';
import type { PosReceiptDto } from './pos.api';
import { hasInvalidPosLineDrafts } from './pos-cart-lines';
import { PosCartPanel } from './pos-cart-panel';
import { buildCustomerDraftPatch, loadPosCart, newSaleDraft, reconcileRestoredPosCart, type PosCheckoutDraft } from './pos-cart-storage';
import { computePosCartTotals } from './pos-cart-totals';
import { PosCatalogPanel } from './pos-catalog-panel';
import { PosPageHeader, type PosWorkstationMode } from './pos-header-badges';
import { PosHandheldView } from './pos-handheld-view';
import { PosQueueAttention } from './pos-queue-attention';
import { PosRapidEntryPanel } from './pos-rapid-entry-panel';
import { POS_WORKSTATION_GRID_CLS } from './pos-workstation-grid';
import { PosReceiptDialog, type PosReceiptMode } from './pos-receipt-dialog';
import { usePosCart } from './use-pos-cart';
import { usePosCheckout } from './use-pos-checkout';
import { usePosCustomerDraft } from './use-pos-customer-draft';
import { usePosCustomerPrices } from './use-pos-customer-prices';
import { usePosOfflineSync } from './use-pos-offline-sync';
import { usePosPendingSearch } from './use-pos-pending-search';
import { usePosShortcuts, type PosCatalogKeyboardHandle } from './use-pos-shortcuts';

const POS_CUSTOMER_INPUT_ID = 'pos-customer-input';

export function PosPage({ data }: { data: KhataOverviewResponse }) {
  const { currencyPrefix } = useLocale();
  const { t } = useTranslation('pos');
  const banksQuery = useActiveBankAccounts();
  const smartQuery = useSmartSettings();
  const priceListsQuery = usePriceListOptions();
  const { branches, postingBranchId } = useActiveBranch();
  const session = useSessionQuery().data;
  const orgId = workspaceScope(session);
  const userId = session?.user.id ?? '';
  const [lastReceipt, setLastReceipt] = useState<PosReceiptDto | null>(null);
  const offline = usePosOfflineSync(orgId, userId, setLastReceipt, !session?.organization?.isolatedDemo);
  const [restored] = useState(() => reconcileRestoredPosCart(loadPosCart(orgId), new Set(offline.items.map((o) => o.clientOfflineId))));
  const [draftState, setDraftState] = useState<PosCheckoutDraft>(restored.draft);
  const [overrideCreditLimit, setOverrideCreditLimit] = useState(false);
  const [workstationMode, setWorkstationMode] = useState<PosWorkstationMode>('rapid');
  const [receiptMode, setReceiptMode] = useState<PosReceiptMode | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const tenderInputRef = useRef<HTMLInputElement | null>(null);
  const catalogNavRef = useRef<PosCatalogKeyboardHandle | null>(null);
  const posCart = usePosCart(restored.cart, {
    isLocked: () => posCheckout.hasPendingRetry,
    onChange: () => setOverrideCreditLimit(false),
    onQtyLimitExceeded: (max) => toast.error(t('page.toast.maxQtyExceeded', { max: max.toLocaleString() })),
  }, restored.lineDrafts);
  const { hasPendingSearch, handle: pendingSearch } = usePosPendingSearch(posCart.saleEpoch, postingBranchId);
  const { cart, cartQtyById } = posCart;
  const isWorkstation = useMediaQuery(WORKSTATION_MEDIA_QUERY);
  const isOffline = !offline.isOnline;
  const canOverridePrice = canEditSalePrice(session);
  const allowPosCreditSales = smartQuery.data?.preferences.allowPosCreditSales !== false;
  const { draft, isNamedCustomer, openBalance, openBalanceMinor, creditLimit, creditLimitMinor } = usePosCustomerDraft(draftState, data.today, allowPosCreditSales);
  const blockZeroCreditLimit = smartQuery.data?.preferences.zeroCreditLimitPolicy === 'block_credit';
  const bankAccounts = banksQuery.data?.accounts ?? [];
  const priceLists = priceListsQuery.data?.priceLists ?? [];
  const defaultPriceListId = priceLists.find((pl) => pl.isDefault)?.id;
  const activeBankCode = draft.bankAccountCode || bankAccounts[0]?.code || '';
  const { pricedCart, priceListName, priceListId, pricingState } = usePosCustomerPrices(orgId, draft.customerId, draft.priceListId, cart, isOffline, defaultPriceListId);
  const hasPendingLineEdit = hasInvalidPosLineDrafts(pricedCart, posCart.lineDrafts, canOverridePrice);
  const { subtotal: cartSubtotal, discount: cartDiscount, total: cartTotal, quote, discountExceedsSubtotal, discountInvalid } = computePosCartTotals(pricedCart, draft.discountType, draft.discountValue, draft.taxRatePct, priceListId);
  const hasQueueAttention = offline.items.length > 0 || offline.legacyItems.length > 0;

  /* Phones would pop the on-screen keyboard */
  function focusSearch() {
    if (isWorkstation) {
      searchInputRef.current?.focus();
    }
  }

  function resetFields(nextDraft: (prev: PosCheckoutDraft) => PosCheckoutDraft) {
    posCart.reset();
    setOverrideCreditLimit(false);
    setDraftState(nextDraft);
    globalThis.requestAnimationFrame(focusSearch);
  }

  function showSaleReceipt(receipt: PosReceiptDto) {
    setLastReceipt(receipt);
    setReceiptMode('sale');
  }

  function closeReceipt() {
    setReceiptMode(null);
    /* Runs after Dialog's own focus restore */
    globalThis.requestAnimationFrame(focusSearch);
  }

  const posCheckout = usePosCheckout({
    orgId, userId, today: data.today, quote, pricingState, hasPendingLineEdit: hasPendingLineEdit || hasPendingSearch, canOverridePrice, discountExceedsSubtotal, initialClientOfflineId: restored.clientOfflineId,
    initialSubmitted: restored.submitted, cart, lineDrafts: posCart.lineDrafts, cartTotal, draft, activeBankCode, postingBranchId, overrideCreditLimit,
    isNamedCustomer, isOffline, onEnqueueOffline: offline.enqueue, onReceipt: showSaleReceipt, onResetCart: () => resetFields(newSaleDraft),
  });

  function patchDraft(patch: Partial<PosCheckoutDraft>) {
    if (posCheckout.hasPendingRetry) {
      return;
    }

    setOverrideCreditLimit(false);
    setDraftState((prev) => ({ ...prev, ...patch }));
  }

  function handleClearCart() {
    if (cart.length === 0 || posCheckout.isBusy) {
      return;
    }

    posCheckout.clearSubmission();
    resetFields((prev) => ({ ...prev, discountValue: '', tendered: '', notes: '', priceListId: '', saleType: 'paid' }));
  }

  function handleToggleSaleType() {
    if (!allowPosCreditSales || posCheckout.hasPendingRetry) {
      return;
    }

    const nextIsCredit = draft.saleType !== 'credit';

    patchDraft(nextIsCredit ? { saleType: 'credit', tendered: '' } : { saleType: 'paid' });

    if (nextIsCredit && !isNamedCustomer) {
      globalThis.requestAnimationFrame(() => document.getElementById(POS_CUSTOMER_INPUT_ID)?.focus());
    }
  }

  usePosShortcuts({
    searchInputRef, tenderInputRef, catalogNavRef, customerInputId: POS_CUSTOMER_INPUT_ID,
    onAdjustLastQty: (delta) => !pendingSearch.hasActive() && posCart.adjustLastQty(delta),
    onClearCart: handleClearCart, onToggleSaleType: handleToggleSaleType,
    onToggleViewMode: isWorkstation ? () => handleWorkstationModeChange(workstationMode === 'rapid' ? 'catalog' : 'rapid') : undefined,
    onCheckout: () => !posCheckout.isBusy && void posCheckout.checkout(),
  });

  function handleWorkstationModeChange(mode: PosWorkstationMode) {
    if (hasPendingLineEdit || hasPendingSearch) {
      toast.error(t('rapid.finishEditingLine'));

      return;
    }

    setWorkstationMode(mode);
    globalThis.requestAnimationFrame(focusSearch);
  }

  const cartPanel = (
    <PosCartPanel
      layout={isWorkstation ? 'workstation' : 'handheld'} hideItems={isWorkstation && workstationMode === 'rapid'}
      pricingState={pricingState} cart={pricedCart} cartSubtotal={cartSubtotal} cartDiscount={cartDiscount} cartTotal={cartTotal} quoteTotalMinor={quote.totalMinor}
      draft={draft} activeBankCode={activeBankCode} bankAccounts={bankAccounts} priceLists={priceLists} activePriceListName={priceListName}
      allowPosCreditSales={allowPosCreditSales} isNamedCustomer={isNamedCustomer} isOffline={isOffline} openBalance={openBalance} openBalanceMinor={openBalanceMinor}
      creditLimit={creditLimit} creditLimitMinor={creditLimitMinor} blockZeroCreditLimit={blockZeroCreditLimit} overrideCreditLimit={overrideCreditLimit}
      hasPendingRetry={posCheckout.hasPendingRetry} pendingRetryIsCredit={posCheckout.pendingRetryIsCredit}
      hasPendingLineEdit={hasPendingLineEdit || hasPendingSearch || discountExceedsSubtotal || discountInvalid} isBusy={posCheckout.isBusy}
      tenderInputRef={tenderInputRef} onCustomerChange={(val, hit) => patchDraft(buildCustomerDraftPatch(val, hit, draftState))}
      onPatchDraft={patchDraft} onOverrideCreditLimitChange={setOverrideCreditLimit} onChangeQty={posCart.changeQty} onRemoveItem={posCart.remove}
      onCartEmptied={focusSearch} onCheckout={() => void posCheckout.checkout()}
    />
  );

  return (
    <div className={isWorkstation ? 'flex min-h-0 flex-1 flex-col gap-3' : 'flex flex-col gap-3'}>
      <PosPageHeader
        showShortcuts={isWorkstation} workstationMode={workstationMode} onWorkstationModeChange={handleWorkstationModeChange}
        taxRatePct={draft.taxRatePct} isOffline={isOffline} cartCount={cart.length} offlineCount={offline.items.length}
        isBusy={posCheckout.isBusy} isSyncing={offline.isSyncing} canReprint={Boolean(lastReceipt) && receiptMode === null}
        onReprint={() => setReceiptMode('reprint')}
        onTaxRateChange={(v) => patchDraft({ taxRatePct: v })} onClearCart={handleClearCart} onSync={() => void offline.sync()}
      />

      {hasQueueAttention && (
        <div className="max-h-32 shrink-0 overflow-y-auto">
          <PosQueueAttention items={offline.items} legacyItems={offline.legacyItems} onReview={offline.review} onDiscard={offline.remove} onAdoptLegacy={offline.adoptLegacy} onDiscardLegacy={offline.discardLegacy} />
        </div>
      )}

      {isWorkstation ? (
        <div className={POS_WORKSTATION_GRID_CLS}>
          {workstationMode === 'rapid' ? (
            <PosRapidEntryPanel
              cart={pricedCart} quoteLines={quote.lines} cartQtyById={cartQtyById} currencyPrefix={currencyPrefix}
              canOverridePrice={canOverridePrice} locked={posCheckout.hasPendingRetry} isOffline={isOffline} searchInputRef={searchInputRef}
              catalogNavRef={catalogNavRef} saleEpoch={posCart.saleEpoch} pendingSearch={pendingSearch} onReserveSeq={posCart.reserveSeq}
              onAdd={posCart.add} onSetQty={posCart.setQty} onSetCustomPrice={posCart.setCustomPrice} onRemoveItem={posCart.remove}
              onAdjustLastQty={posCart.adjustLastQty} lineDrafts={posCart.lineDrafts} onLineDraftChange={posCart.setLineDraft}
            />
          ) : (
            <PosCatalogPanel
              cartQtyById={cartQtyById} currencyPrefix={currencyPrefix} isOffline={isOffline} searchInputRef={searchInputRef}
              catalogNavRef={catalogNavRef} saleEpoch={posCart.saleEpoch} pendingSearch={pendingSearch} onReserveSeq={posCart.reserveSeq}
              onAdd={posCart.add} onAdjustLastQty={posCart.adjustLastQty}
            />
          )}
          {cartPanel}
        </div>
      ) : (
        <PosHandheldView
          cartQtyById={cartQtyById} currencyPrefix={currencyPrefix} searchInputRef={searchInputRef}
          catalogNavRef={catalogNavRef} saleEpoch={posCart.saleEpoch} isOffline={isOffline} pendingSearch={pendingSearch}
          cart={cartPanel} onReserveSeq={posCart.reserveSeq} onAdd={posCart.add}
        />
      )}

      <PosReceiptDialog orgName={data.org.name} branches={branches} receipt={receiptMode ? lastReceipt : null} mode={receiptMode ?? 'sale'} onClose={closeReceipt} />
    </div>
  );
}
