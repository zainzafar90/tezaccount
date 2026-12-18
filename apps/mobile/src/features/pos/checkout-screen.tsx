import { minorStringToBigInt, type MinorUnits } from '@tezaccount/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, IconButton } from '../../design/button';
import { Card } from '../../design/card';
import { RegisterRow } from '../../design/register';
import { Notice, ScreenState } from '../../design/screen-state';
import { Screen } from '../../design/screen';
import { Segments } from '../../design/segments';
import { font, space } from '../../design/tokens';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import { stockCapFor } from '../catalog/catalog-stock';
import { useCatalog } from '../catalog/use-catalog';
import { CartLineRow } from './cart-line-row';
import { unavailablePricingMessage } from './cash-feedback';
import { CheckoutCreditCard } from './checkout-credit-card';
import { CheckoutFooter } from './checkout-footer';
import { PendingCreditBanner } from './pending-credit-banner';
import { PosCustomerSheet, PosPriceListSheet } from './pos-pickers';
import { evaluateCreditSale, isNamedPosCustomer, priceListChipLabel, type PosCustomer } from './pos-pricing';
import { usePosCustomerBalance } from './pos-pricing.api';
import { usePos } from './pos-provider';
import { cashTenderOptions, parseCashInput } from './pos-quote';
import { SaleCompleteView } from './sale-complete-view';
import { TenderPicker } from './tender-picker';
import { useCheckoutSubmit } from './use-checkout-submit';

const SALE_MODES = ['Cash', 'Credit'] as const;

function tenderedAmount(customText: string, selected: MinorUnits | null, totalMinor: MinorUnits): MinorUnits | null {
  return customText.trim() ? parseCashInput(customText) : (selected ?? totalMinor);
}

export function CheckoutScreen() {
  const router = useRouter();
  const { session, organization } = useWorkspace();
  const access = accessFor(session);
  const pos = usePos();
  const catalog = useCatalog(organization.id, pos.sales);
  const { submitting, completedSale, markCompleted, serverLimitBlockedFor, error, clearFeedback, submit } = useCheckoutSubmit();
  const [selected, setSelected] = useState<MinorUnits | null>(null);
  const [customText, setCustomText] = useState('');
  const [overrideFor, setOverrideFor] = useState<string | null>(null);
  const [picker, setPicker] = useState<'customer' | 'priceList' | null>(null);
  const isCredit = pos.creditAllowed && pos.saleType === 'credit';
  const isNamed = isNamedPosCustomer(pos.customer);
  const balance = usePosCustomerBalance(pos.customer?.id, isCredit && isNamed);
  const activeBalance = balance.data && balance.data.customerId === pos.customer?.id ? balance.data : undefined;
  const openBalanceMinor = activeBalance?.openBalanceMinor;
  const fallbackLimit = pos.customer?.creditLimitMinor ? minorStringToBigInt(pos.customer.creditLimitMinor) : undefined;
  const creditLimitMinor = activeBalance?.creditLimitMinor ?? fallbackLimit;
  const tendered = tenderedAmount(customText, selected, pos.priced.totalMinor);
  const shortBy = tendered === null ? null : pos.priced.totalMinor - tendered;
  const paidNow = pos.paidNowText.trim() ? parseCashInput(pos.paidNowText) : 0n;
  const creditEval = evaluateCreditSale({
    totalMinor: pos.priced.totalMinor, paidNowMinor: paidNow, openBalanceMinor, creditLimitMinor, blockZeroCreditLimit: pos.blockZeroCreditLimit,
  });
  const creditSignature = `${pos.customer?.id ?? ''}:${pos.priced.quote.totalMinor}:${paidNow?.toString() ?? ''}`;
  const serverLimitBlocked = serverLimitBlockedFor === creditSignature;
  const needsOverride = creditEval.overLimit || serverLimitBlocked;
  const overrideCreditLimit = needsOverride && overrideFor === creditSignature;
  const blockedByLimit = needsOverride && !(access.creditLimitOverride && overrideCreditLimit);
  const pricingReady = pos.pricingState === 'ready' && pos.priced.totalMinor > 0n;
  const blockedByPending = Boolean(pos.pendingCredit);
  const canCash = !blockedByPending && pos.cart.length > 0 && pricingReady && shortBy !== null && shortBy <= 0n;
  const canCredit = !blockedByPending && pos.cart.length > 0 && pricingReady && pos.sync.online && isNamed
    && creditEval.validAmount && !creditEval.exceedsTotal && !creditEval.fullPaidOnCredit && !blockedByLimit;
  const canComplete = !submitting && (isCredit ? canCredit : canCash);
  const tierLabel = priceListChipLabel(pos.priceList, pos.autoOptionName, null);
  const showPriceListRow = (pos.priceListsEnabled && (pos.priceListOptions.length > 0 || pos.priceList.kind !== 'auto'))
    || (!pos.sync.online && !pos.optionsKnown);

  const selectAmount = (amount: MinorUnits) => {
    setSelected(amount);
    setCustomText('');
  };

  const selectMode = (mode: string) => {
    pos.setSaleType(mode === 'Credit' ? 'credit' : 'paid');
    setOverrideFor(null);
    clearFeedback();
  };

  const selectCustomer = (next: PosCustomer | null) => {
    pos.setCustomer(next);
    setOverrideFor(null);
    clearFeedback();
  };

  const changePaidNow = (text: string) => {
    pos.setPaidNowText(text);
    setOverrideFor(null);
    clearFeedback();
  };

  if (completedSale) {
    const liveSale = pos.sales.find((sale) => sale.id === completedSale.id) ?? completedSale;

    return <SaleCompleteView sale={liveSale} online={pos.sync.online} onDone={() => router.back()} />;
  }

  if (pos.cart.length === 0 && !pos.pendingCredit) {
    return (
      <Screen edges={['top', 'bottom']}>
        <View style={styles.empty}>
          <ScreenState icon="cart-outline" title="Your cart is empty" detail="Add a product to start a sale.">
            <Button label="Back to products" onPress={() => router.back()} />
          </ScreenState>
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.titleRow}>
        <Text accessibilityRole="header" style={font.title}>Checkout</Text>
        <IconButton icon="close" label="Close checkout" disabled={submitting} onPress={() => router.back()} />
      </View>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <View style={styles.section}>
          <PendingCreditBanner onResolved={(saved) => (saved ? markCompleted(saved) : router.back())} />
          {pos.cart.length > 0 ? (
            <View style={styles.section} pointerEvents={submitting || blockedByPending ? 'none' : 'auto'}>
              <Card>
                <RegisterRow
                  title={pos.customer ? pos.customer.businessName : 'Walk-in customer'}
                  detail={pos.customer ? (pos.customer.accountNumber || pos.customer.phone) : 'Cash counter'}
                  caption="Change"
                  onPress={() => setPicker('customer')}
                />
                {showPriceListRow ? (
                  <RegisterRow title="Price list" detail={tierLabel} caption="Change" onPress={() => setPicker('priceList')} />
                ) : null}
              </Card>
              {pos.creditAllowed ? <Segments options={SALE_MODES} value={isCredit ? 'Credit' : 'Cash'} onChange={selectMode} /> : null}
              {pos.pricingState === 'loading' ? <Notice message="Updating customer and price list rates…" /> : null}
              {pos.pricingState === 'unavailable' ? (
                <View style={styles.retryWrap}>
                  <Notice message={unavailablePricingMessage(pos.sync.online, !pos.customer && pos.priceList.kind === 'auto')} />
                  {pos.sync.online ? <Button label="Retry prices" size="sm" tone="secondary" onPress={pos.retryPricing} /> : null}
                </View>
              ) : null}
              <Card>
                {pos.pricedCart.map((line, index) => (
                  <CartLineRow
                    key={line.productId} line={line} lineTotalMinor={pos.priced.quote.lines[index]?.lineTotalMinor ?? '0'}
                    maxQty={stockCapFor(catalog.byId, line.productId)}
                    onStep={(productId, delta) => pos.cartDispatch({ type: 'step', productId, delta })}
                  />
                ))}
              </Card>
              <Card>
                {isCredit ? (
                  <CheckoutCreditCard
                    customer={pos.customer} isNamedCustomer={isNamed} online={pos.sync.online}
                    paidNowText={pos.paidNowText} onPaidNowChange={changePaidNow}
                    evaluation={creditEval} openBalanceMinor={openBalanceMinor} creditLimitMinor={creditLimitMinor}
                    canOverrideCreditLimit={access.creditLimitOverride} overrideCreditLimit={overrideCreditLimit}
                    onOverrideChange={(checked) => setOverrideFor(checked ? creditSignature : null)}
                    serverLimitBlocked={serverLimitBlocked} onPickCustomer={() => setPicker('customer')}
                  />
                ) : (
                  <TenderPicker
                    options={cashTenderOptions(pos.priced.totalMinor)} tendered={tendered} selected={selected} customText={customText}
                    onSelect={selectAmount} onCustomChange={setCustomText}
                  />
                )}
              </Card>
            </View>
          ) : null}
        </View>
      </ScrollView>
      {pos.cart.length > 0 ? (
        <CheckoutFooter
          isCredit={isCredit} totalMinor={pos.priced.totalMinor} priceListName={pos.resolvedPriceListName}
          shortBy={shortBy} onCreditMinor={creditEval.onCreditMinor} canComplete={canComplete}
          submitting={submitting} error={error}
          onComplete={() => void submit({ isCredit, canComplete, tendered, paidNow, overrideCreditLimit, creditSignature })}
        />
      ) : null}
      <PosCustomerSheet visible={picker === 'customer'} selected={pos.customer} onClose={() => setPicker(null)} onSelect={selectCustomer} />
      <PosPriceListSheet
        visible={picker === 'priceList'} selection={pos.priceList} options={pos.priceListOptions}
        resolvedName={pos.autoOptionName} onSelect={pos.setPriceList} onClose={() => setPicker(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: space.lg, paddingBottom: space.lg },
  section: { gap: space.md },
  retryWrap: { gap: space.sm },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingLeft: space.lg, paddingRight: space.sm, paddingTop: space.sm },
  empty: { flex: 1, justifyContent: 'center' },
});
