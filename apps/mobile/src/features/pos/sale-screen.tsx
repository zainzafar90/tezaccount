import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Screen } from '../../design/screen';
import { colors, radius, space, TOUCH_MIN } from '../../design/tokens';
import { useWorkspace } from '../auth/workspace-context';
import { CatalogStatus } from '../catalog/catalog-status';
import { findByScan, searchCatalog } from '../catalog/catalog-search';
import type { CatalogProduct } from '../catalog/catalog.types';
import { useCatalog } from '../catalog/use-catalog';
import { CartBar } from './cart-bar';
import { usePos } from './pos-provider';
import { ProductRow } from './product-row';

export function SaleScreen() {
  const router = useRouter();
  const { organization } = useWorkspace();
  const catalog = useCatalog(organization.id);
  const { cart, cartDispatch } = usePos();
  const [query, setQuery] = useState('');
  const results = useMemo(() => searchCatalog(catalog.index, query), [catalog.index, query]);
  const qtyById = useMemo(() => new Map(cart.map((line) => [line.productId, line.qty])), [cart]);

  const addProduct = useCallback((product: CatalogProduct) => {
    void Haptics.selectionAsync();
    cartDispatch({ type: 'add', product });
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
        <View style={styles.search}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={addTypedCode}
            placeholder="Search name, code or barcode"
            placeholderTextColor={colors.disabled}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            style={styles.input}
          />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Scan barcode" onPress={() => router.push('/scan')} style={styles.scan}>
          <Ionicons name="barcode-outline" size={24} color="#ffffff" />
        </Pressable>
      </View>
      <CatalogStatus
        savedAt={catalog.snapshot?.savedAt}
        productCount={catalog.index.length}
        isFetching={catalog.isFetching}
        error={catalog.error}
        onRetry={() => void catalog.refetch()}
      />
      <FlatList
        data={results}
        keyExtractor={(product) => product.id}
        renderItem={({ item }) => <ProductRow product={item} qtyInCart={qtyById.get(item.id) ?? 0} onAdd={addProduct} />}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListEmptyComponent={<Text style={styles.empty}>{query ? `No product matches “${query.slice(0, 40)}”` : 'No products to sell yet. Add them on the web.'}</Text>}
      />
      <CartBar />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', gap: space.sm, padding: space.lg, paddingBottom: space.sm },
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: TOUCH_MIN,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  input: { flex: 1, fontSize: 16, color: colors.text },
  scan: { width: TOUCH_MIN, height: TOUCH_MIN, borderRadius: radius.md, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  empty: { padding: space.xl, textAlign: 'center', color: colors.muted, fontSize: 15 },
});
