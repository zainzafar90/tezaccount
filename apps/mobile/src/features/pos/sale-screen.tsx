import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { IconButton } from '../../design/button';
import { TextField } from '../../design/text-field';
import { Screen } from '../../design/screen';
import { colors, font, radius, space, TOUCH_MIN } from '../../design/tokens';
import { useWorkspace } from '../auth/workspace-context';
import { CatalogEmpty } from '../catalog/catalog-empty';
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
          <Text accessibilityRole="header" style={font.title}>New sale</Text>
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
              placeholder="Name, code or barcode"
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
            <Ionicons name="barcode-outline" size={26} color={colors.accentText} />
          </Pressable>
        </View>
      </View>
      <FlatList
        data={results}
        keyExtractor={(product) => product.id}
        renderItem={({ item }) => (
          <ProductRow product={item} qtyInCart={qtyById.get(item.id) ?? 0} onAdd={addProduct} onRemove={removeOne} />
        )}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListEmptyComponent={
          <CatalogEmpty
            catalog={catalog}
            searching={Boolean(query.trim())}
            onClear={() => setQuery('')}
          />
        }
      />
      <CartBar />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: space.md, padding: space.lg, borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: space.xs },
  controls: { flexDirection: 'row', gap: space.sm },
  search: { flex: 1 },
  scan: { width: TOUCH_MIN + 2, minHeight: TOUCH_MIN, borderRadius: radius.md, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  pressed: { backgroundColor: colors.mint },
});
