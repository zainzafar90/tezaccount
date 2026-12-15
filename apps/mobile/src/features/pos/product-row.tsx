import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatRupees } from '../../design/money';
import { colors, radius, space } from '../../design/tokens';
import type { CatalogProduct } from '../catalog/catalog.types';

interface ProductRowProps {
  product: CatalogProduct;
  qtyInCart: number;
  onAdd: (product: CatalogProduct) => void;
}

function stockLabel(product: CatalogProduct): string {
  if (product.isService) {
    return 'Service';
  }

  return product.stockOnHand > 0 ? `${product.stockOnHand} in stock` : 'Out of stock';
}

export const ProductRow = memo(function ProductRow({ product, qtyInCart, onAdd }: ProductRowProps) {
  const lowStock = !product.isService && product.stockOnHand <= 0;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Add ${product.name}, ${formatRupees(product.priceMinor)}`}
      onPress={() => onAdd(product)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={2}>{product.name}</Text>
        <Text style={[styles.meta, lowStock && styles.warn]}>{product.code} · {stockLabel(product)}</Text>
      </View>
      <Text style={styles.price}>{formatRupees(product.priceMinor)}</Text>
      {qtyInCart > 0 ? <Text style={styles.badge}>{qtyInCart}</Text> : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 64,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  pressed: { backgroundColor: colors.accentSoft },
  info: { flex: 1, gap: 2 },
  name: { fontSize: 15, fontWeight: '600', color: colors.text },
  meta: { fontSize: 13, color: colors.muted },
  warn: { color: colors.warn },
  price: { fontSize: 15, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  badge: {
    minWidth: 26,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
    overflow: 'hidden',
  },
});
