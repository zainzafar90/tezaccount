import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatRupees } from '../../design/money';
import { colors, font, radius, space, typeface } from '../../design/tokens';
import type { CatalogProduct } from '../catalog/catalog.types';
import { MAX_LINE_QTY } from './pos-cart';
import { QuantityStepper } from './quantity-stepper';
import { unitPriceLabel } from './unit-price';

interface ProductRowProps {
  product: CatalogProduct;
  qtyInCart: number;
  displayPriceMinor?: string;
  displayDiscountBps?: number;
  onAdd: (product: CatalogProduct) => void;
  onRemove: (id: string) => void;
}

function stockLabel(product: CatalogProduct): string {
  if (product.isService) {
    return 'Service';
  }

  return product.stockOnHand > 0 ? `${product.stockOnHand} in stock` : 'Out of stock';
}

export const ProductRow = memo(function ProductRow({
  product,
  qtyInCart,
  displayPriceMinor,
  displayDiscountBps,
  onAdd,
  onRemove,
}: ProductRowProps) {
  const lowStock = !product.isService && product.stockOnHand <= 0;
  const selected = qtyInCart > 0;
  const effectivePrice = displayPriceMinor ?? product.priceMinor;
  const effectiveDiscount = displayDiscountBps ?? product.itemDiscountBps;
  const price = selected ? unitPriceLabel(effectivePrice, effectiveDiscount) : formatRupees(effectivePrice);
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
            <View style={styles.plus}><Ionicons name="add" size={20} color={colors.bg} /></View>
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
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: space.lg },
  selected: { backgroundColor: colors.selected },
  add: {
    flex: 1,
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingLeft: space.lg,
    paddingVertical: space.md,
  },
  info: { flex: 1, minWidth: 0, gap: 3, paddingRight: space.xs },
  pressed: { backgroundColor: colors.accentSoft },
  warn: { color: colors.warn, ...typeface.semibold },
  price: { ...font.money, ...typeface.semibold, color: colors.accentText, maxWidth: '43%', textAlign: 'right' },
  unit: { ...font.money, fontSize: 13, color: colors.accentText },
  plus: { backgroundColor: colors.accent, borderRadius: radius.pill, width: 34, height: 34, justifyContent: 'center', alignItems: 'center' },
});
