import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { IconButton } from '../../design/button';
import { CardBottom, CardCell, CardTop } from '../../design/card-list';
import { Screen } from '../../design/screen';
import { TextField } from '../../design/text-field';
import { useToast } from '../../design/toast';
import { cardShadow, colors, font, radius, space } from '../../design/tokens';
import { useWorkspace } from '../auth/workspace-context';
import { CatalogEmpty } from '../catalog/catalog-empty';
import { buildCatalogDisplayItems, familyCartQty, findFamilyGroup } from '../catalog/catalog-families';
import { findByScan, searchCatalog } from '../catalog/catalog-search';
import { stockBlockReason } from '../catalog/catalog-stock';
import { CatalogStatus } from '../catalog/catalog-status';
import { FamilyPickerSheet, FamilyRow } from '../catalog/family-picker-sheet';
import type { CatalogProduct } from '../catalog/catalog.types';
import { useCatalog } from '../catalog/use-catalog';
import { CartBar } from './cart-bar';
import { PendingCreditBanner } from './pending-credit-banner';
import { PosContextBar } from './pos-context-bar';
import { shouldShowPendingCreditBanner } from './pos-credit-idempotency';
import { PosCustomerSheet, PosPriceListSheet } from './pos-pickers';
import { usePos } from './pos-provider';
import { ProductRow } from './product-row';

const DISPLAY_LIMIT = 80;

export function SaleScreen() {
  const router = useRouter();
  const toast = useToast();
  const { organization } = useWorkspace();
  const {
    cart, pricedCart, cartDispatch, customer, setCustomer, pendingCredit, creditSubmitting, sales,
    priceList, setPriceList, priceListOptions, optionsKnown, autoOptionName, priceListsEnabled, sync,
  } = usePos();
  const catalog = useCatalog(organization.id, sales);
  const [query, setQuery] = useState('');
  const [activeFamilyId, setActiveFamilyId] = useState<string | null>(null);
  const [picker, setPicker] = useState<'customer' | 'priceList' | null>(null);
  const searching = Boolean(query.trim());
  const results = useMemo(() => searchCatalog(catalog.index, query, Number.MAX_SAFE_INTEGER), [catalog.index, query]);
  const allDisplayItems = useMemo(() => buildCatalogDisplayItems(results, searching), [results, searching]);
  const displayItems = useMemo(() => allDisplayItems.slice(0, DISPLAY_LIMIT), [allDisplayItems]);
  const activeFamily = useMemo(() => findFamilyGroup(allDisplayItems, activeFamilyId), [allDisplayItems, activeFamilyId]);
  const qtyById = useMemo(() => new Map(cart.map((line) => [line.productId, line.qty])), [cart]);
  const pricedById = useMemo(() => new Map(pricedCart.map((line) => [line.productId, line])), [pricedCart]);

  const addProduct = useCallback((product: CatalogProduct) => {
    const blocked = stockBlockReason(product, qtyById.get(product.id) ?? 0);

    if (blocked) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      toast(blocked, 'error');

      return;
    }

    void Haptics.selectionAsync();
    cartDispatch({ type: 'add', product });
  }, [cartDispatch, qtyById, toast]);

  const removeOne = useCallback((productId: string) => {
    cartDispatch({ type: 'step', productId, delta: -1 });
  }, [cartDispatch]);

  const addTypedCode = () => {
    const product = findByScan(catalog.index, query);

    if (product) {
      addProduct(product);
      setQuery('');
    }
  };

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.title}>
          <Text accessibilityRole="header" style={font.title}>Point of Sale</Text>
          {catalog.snapshot && catalog.index.length > 0 ? (
            <CatalogStatus
              savedAt={catalog.snapshot.savedAt}
              productCount={catalog.index.length}
              isFetching={catalog.isFetching}
              error={catalog.error}
              onRetry={() => void catalog.refetch()}
            />
          ) : null}
        </View>
        <View style={styles.controls}>
          <View style={styles.search}>
            <TextField
              label="Search by name, code or barcode"
              hideLabel
              icon="search"
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={addTypedCode}
              placeholder="Search product name, code or barcode"
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              trailing={query ? <IconButton icon="close-circle" label="Clear search" onPress={() => setQuery('')} /> : null}
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Scan barcode"
            onPress={() => router.push('/scan')}
            style={({ pressed }) => [styles.scan, pressed && styles.pressed]}
          >
            <Ionicons name="barcode-outline" size={22} color={colors.text} />
          </Pressable>
        </View>
        <PosContextBar
          customer={customer}
          priceList={priceList}
          autoPriceListName={autoOptionName}
          showPriceList={(priceListsEnabled && (priceListOptions.length > 0 || priceList.kind !== 'auto')) || (!sync.online && !optionsKnown)}
          onPressCustomer={() => setPicker('customer')}
          onPressPriceList={() => setPicker('priceList')}
        />
        {shouldShowPendingCreditBanner(pendingCredit, creditSubmitting) ? <PendingCreditBanner /> : null}
      </View>
      <FlatList
        data={displayItems}
        keyExtractor={(item) => item.key}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={catalog.isFetching} onRefresh={() => void catalog.refetch()} />}
        ListHeaderComponent={displayItems.length ? <CardTop /> : undefined}
        ListFooterComponent={displayItems.length ? <CardBottom /> : undefined}
        renderItem={({ item, index }) => (
          <CardCell divider={index > 0}>
            {item.kind === 'family' ? (
              <FamilyRow family={item.family} cartQty={familyCartQty(item.family, qtyById)} onPress={(fam) => setActiveFamilyId(fam.id)} />
            ) : (
              <ProductRow
                product={item.product}
                qtyInCart={qtyById.get(item.product.id) ?? 0}
                displayPriceMinor={pricedById.get(item.product.id)?.unitPriceMinor}
                displayDiscountBps={pricedById.get(item.product.id)?.itemDiscountBps}
                onAdd={addProduct}
                onRemove={removeOne}
              />
            )}
          </CardCell>
        )}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListEmptyComponent={<CatalogEmpty catalog={catalog} searching={searching} onClear={() => setQuery('')} />}
      />
      <FamilyPickerSheet
        family={activeFamily}
        qtyById={qtyById}
        pricedById={pricedById}
        onAdd={addProduct}
        onRemove={removeOne}
        onClose={() => setActiveFamilyId(null)}
      />
      <PosCustomerSheet visible={picker === 'customer'} selected={customer} onSelect={setCustomer} onClose={() => setPicker(null)} />
      <PosPriceListSheet
        visible={picker === 'priceList'}
        selection={priceList}
        options={priceListOptions}
        resolvedName={autoOptionName}
        onSelect={setPriceList}
        onClose={() => setPicker(null)}
      />
      <CartBar />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: space.md, paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.md },
  list: { paddingHorizontal: space.lg, paddingBottom: space.lg },
  title: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: space.xs },
  controls: { flexDirection: 'row', gap: space.sm },
  search: { flex: 1 },
  scan: { width: 44, minHeight: 44, borderRadius: radius.md, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', ...cardShadow, elevation: 0 },
  pressed: { backgroundColor: colors.surface },
});
