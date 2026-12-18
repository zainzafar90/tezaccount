import { useDeferredValue, useMemo, useState, type Dispatch } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { isAccessFailure } from '../../core/api-error';
import { Button } from '../../design/button';
import { formatRupees } from '../../design/money';
import { CardBottom, CardCell, CardTop } from '../../design/card-list';
import { QueryState, RegisterRow } from '../../design/register';
import { ScreenState } from '../../design/screen-state';
import { TextField } from '../../design/text-field';
import { useToast } from '../../design/toast';
import { colors, font, space } from '../../design/tokens';
import { useWorkspace } from '../auth/workspace-context';
import { CatalogEmpty } from '../catalog/catalog-empty';
import { buildCatalogDisplayItems, familyCartQty, findFamilyGroup } from '../catalog/catalog-families';
import { FamilyPickerSheet, FamilyRow } from '../catalog/family-picker-sheet';
import { searchCatalog } from '../catalog/catalog-search';
import { stockBlockReason } from '../catalog/catalog-stock';
import type { CatalogProduct } from '../catalog/catalog.types';
import { useCatalog } from '../catalog/use-catalog';
import { cartItemCount, type CartAction, type CartLine } from '../pos/pos-cart';
import { priceCart } from '../pos/pos-quote';
import { ProductRow } from '../pos/product-row';
import { useCustomerChoices } from './billing.api';
import type { CustomerChoice } from './billing-responses';

interface ProductsProps {
  lines: CartLine[];
  dispatch: Dispatch<CartAction>;
  onDone: () => void;
}

const PAGE_SIZE = 25;

export function InvoiceCustomers({ onChoose }: { onChoose: (customer: CustomerChoice) => void }) {
  const [search, setSearch] = useState('');
  const customers = useCustomerChoices(useDeferredValue(search));
  const items = customers.data?.pages.flatMap((page) => page.items).filter((row) => row.status === 'active') ?? [];
  const denied = isAccessFailure(customers.error);

  return (
    <>
      <View style={styles.search}>
        <TextField label="Choose a customer" hideLabel icon="search" value={search} onChangeText={setSearch}
          maxLength={100} autoCorrect={false} placeholder="Search customer name, phone or number" />
      </View>
      <FlatList
        data={denied ? [] : items}
        keyExtractor={(row) => row.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.customers}
        refreshControl={<RefreshControl refreshing={customers.isRefetching} onRefresh={() => void customers.refetch()} />}
        ListHeaderComponent={items.length ? <CardTop /> : undefined}
        renderItem={({ item, index }) => (
          <CardCell divider={index > 0}>
            <RegisterRow
              title={item.businessName}
              detail={[item.phone, item.accountNumber, item.priceListName].filter(Boolean).join(' · ')}
              onPress={() => onChoose(item)}
            />
          </CardCell>
        )}
        ListEmptyComponent={!customers.error && !customers.isPending ? (
          <ScreenState icon="people-outline" title={search.trim() ? 'No matching customers' : 'No active customers'} />
        ) : undefined}
        ListFooterComponent={
          <View>
            {items.length ? <CardBottom /> : null}
            <QueryState busy={customers.isPending} error={customers.error} retry={() => void customers.refetch()} />
            {customers.hasNextPage && !denied ? (
              <Button label="Load more" tone="quiet" busy={customers.isFetchingNextPage} onPress={() => void customers.fetchNextPage()} />
            ) : null}
          </View>
        }
      />
    </>
  );
}

export function InvoiceProducts({ lines, dispatch, onDone }: ProductsProps) {
  const toast = useToast();
  const { organization } = useWorkspace();
  const catalog = useCatalog(organization.id);
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [activeFamilyId, setActiveFamilyId] = useState<string | null>(null);
  const searching = Boolean(search.trim());
  const results = useMemo(() => searchCatalog(catalog.index, search, Number.MAX_SAFE_INTEGER), [catalog.index, search]);
  const allDisplayItems = useMemo(() => buildCatalogDisplayItems(results, searching), [results, searching]);
  const displayItems = useMemo(() => allDisplayItems.slice(0, limit), [allDisplayItems, limit]);
  const activeFamily = useMemo(() => findFamilyGroup(allDisplayItems, activeFamilyId), [allDisplayItems, activeFamilyId]);
  const selected = useMemo(() => new Map(lines.map((line) => [line.productId, line.qty])), [lines]);
  const count = cartItemCount(lines);
  const estimate = priceCart(lines);
  const denied = isAccessFailure(catalog.error);

  const addProduct = (product: CatalogProduct) => {
    const blocked = stockBlockReason(product, selected.get(product.id) ?? 0);

    if (blocked) {
      toast(blocked, 'error');

      return;
    }

    dispatch({ type: 'add', product });
  };

  const find = (value: string) => {
    setSearch(value);
    setLimit(PAGE_SIZE);
  };

  return (
    <>
      <View style={styles.search}>
        <TextField label="Add products" hideLabel icon="search" value={search} onChangeText={find}
          autoCorrect={false} placeholder="Search product name, code or barcode" />
      </View>
      {catalog.error ? <QueryState error={catalog.error} retry={() => void catalog.refetch()} /> : null}
      <FlatList
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        data={denied ? [] : displayItems}
        keyExtractor={(item) => item.key}
        contentContainerStyle={styles.customers}
        ListHeaderComponent={displayItems.length ? <CardTop /> : undefined}
        refreshControl={<RefreshControl refreshing={catalog.isFetching} onRefresh={() => void catalog.refetch()} />}
        renderItem={({ item, index }) => (
          <CardCell divider={index > 0}>
            {item.kind === 'family' ? (
              <FamilyRow family={item.family} cartQty={familyCartQty(item.family, selected)} onPress={(fam) => setActiveFamilyId(fam.id)} />
            ) : (
              <ProductRow product={item.product} qtyInCart={selected.get(item.product.id) ?? 0}
                onAdd={addProduct}
                onRemove={(productId) => dispatch({ type: 'step', productId, delta: -1 })} />
            )}
          </CardCell>
        )}
        ListEmptyComponent={!catalog.error ? (
          <CatalogEmpty catalog={catalog} searching={searching} onClear={() => find('')} />
        ) : undefined}
        ListFooterComponent={
          <View>
            {displayItems.length ? <CardBottom /> : null}
            {!denied && allDisplayItems.length > limit ? (
              <Button label="Load more" tone="quiet" onPress={() => setLimit(limit + PAGE_SIZE)} />
            ) : null}
          </View>
        }
      />
      <FamilyPickerSheet
        family={activeFamily}
        qtyById={selected}
        onAdd={addProduct}
        onRemove={(productId) => dispatch({ type: 'step', productId, delta: -1 })}
        onClose={() => setActiveFamilyId(null)}
      />
      <View style={styles.footer}>
        {count > 0 ? (
          <View style={styles.estimate}>
            <Text style={font.small}>Catalog estimate · {count} {count === 1 ? 'item' : 'items'}</Text>
            <Text style={font.money}>{formatRupees(estimate.totalMinor)}</Text>
          </View>
        ) : null}
        <Button label={count ? 'Review invoice' : 'Back to invoice'} onPress={onDone} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  search: { paddingHorizontal: space.lg, paddingBottom: space.sm },
  customers: { paddingHorizontal: space.lg },
  footer: { padding: space.lg, gap: space.md, backgroundColor: colors.bg, borderTopWidth: 1, borderTopColor: colors.border },
  estimate: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: space.sm },
});
