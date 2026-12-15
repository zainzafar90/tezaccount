import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatRupees } from '../../design/money';
import { colors, font, radius, space } from '../../design/tokens';
import type { CatalogProduct } from '../catalog/catalog.types';
import { MAX_LINE_QTY } from './pos-cart';
import { QuantityStepper } from './quantity-stepper';
import { unitPriceLabel } from './unit-price';

interface ProductRowProps {
  product: CatalogProduct;
  qtyInCart: number;
  onAdd: (product: CatalogProduct) => void;
  onRemove: (id: string) => void;
}

function stockLabel(product: CatalogProduct): string {
  if (product.isService) {
    return 'Service';
  }

  return product.stockOnHand > 0 ? `${product.stockOnHand} in stock` : 'Out of stock';
}

export const ProductRow = memo(function ProductRow({ product, qtyInCart, onAdd, onRemove }: ProductRowProps) {
  const lowStock = !product.isService && product.stockOnHand <= 0;
  const selected = qtyInCart > 0;
  const price = selected ? unitPriceLabel(product.priceMinor, product.itemDiscountBps) : formatRupees(product.priceMinor);
  const stock = stockLabel(product);

  return (
    <View style={[styles.row, selected && styles.selected]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Add ${product.name}, ${price}, ${product.code}, ${stock}, ${qtyInCart} in cart`}
        accessibilityState={{ disabled: qtyInCart >= MAX_LINE_QTY }}
        disabled={qtyInCart >= MAX_LINE_QTY}
        onPress={() => onAdd(product)}
        style={({ pressed }) => [styles.add, pressed && styles.pressed]}
      >
        <View style={styles.info}>
          <Text style={font.label}>{product.name}</Text>
          <Text style={font.small}>
            {product.code} · <Text style={lowStock && styles.warn}>{stock}</Text>
          </Text>
          {selected ? <Text style={styles.unit}>{price}</Text> : null}
        </View>
        {selected ? null : (
          <>
            <Text style={styles.price}>{price}</Text>
            <View style={styles.plus}><Ionicons name="add" size={22} color={colors.accentText} /></View>
          </>
        )}
      </Pressable>
      {selected ? (
        <QuantityStepper
          name={product.name}
          qty={qtyInCart}
          onStep={(delta) => delta === 1 ? onAdd(product) : onRemove(product.id)}
        />
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: space.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  selected: { backgroundColor: colors.selected },
  add: {
    flex: 1,
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingLeft: space.lg,
    paddingVertical: space.md,
  },
  info: { flex: 1, minWidth: 0, gap: 3, paddingRight: space.xs },
  pressed: { backgroundColor: colors.accentSoft },
  warn: { color: colors.warn, fontWeight: '600' },
  price: { ...font.money, maxWidth: '43%', textAlign: 'right' },
  unit: { ...font.money, fontSize: 14, color: colors.accentText },
  plus: { backgroundColor: colors.accentSoft, borderRadius: radius.pill, width: 34, height: 34, justifyContent: 'center', alignItems: 'center' },
});
