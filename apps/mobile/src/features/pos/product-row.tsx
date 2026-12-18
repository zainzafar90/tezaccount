import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatRupees } from '../../design/money';
import { colors, font, radius, space, typeface } from '../../design/tokens';
import { availableStockQty, canAddMore, isOutOfStock } from '../catalog/catalog-stock';
import type { CatalogProduct } from '../catalog/catalog.types';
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

  const available = availableStockQty(product);

  return available > 0 ? `${available} in stock` : 'Out of stock';
}

export const ProductRow = memo(function ProductRow({
  product,
  qtyInCart,
  displayPriceMinor,
  displayDiscountBps,
  onAdd,
  onRemove,
}: ProductRowProps) {
  const maxQty = availableStockQty(product);
  const outOfStock = isOutOfStock(product);
  const selected = qtyInCart > 0;
  const canAdd = canAddMore(product, qtyInCart);
  const rowDisabled = outOfStock && !selected;
  const stockAlert = outOfStock || (!product.isService && qtyInCart > maxQty);
  const effectivePrice = displayPriceMinor ?? product.priceMinor;
  const effectiveDiscount = displayDiscountBps ?? product.itemDiscountBps;
  const price = selected ? unitPriceLabel(effectivePrice, effectiveDiscount) : formatRupees(effectivePrice);
  const stock = stockLabel(product);
  const accessibilityLabel = rowDisabled
    ? `${product.name}, ${price}, ${product.code}, Out of stock`
    : `Add ${product.name}, ${price}, ${product.code}, ${stock}, ${qtyInCart} in cart`;

  return (
    <View style={[styles.row, selected && styles.selected, rowDisabled && styles.disabledRow]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled: !canAdd }}
        disabled={!canAdd}
        onPress={() => onAdd(product)}
        style={({ pressed }) => [styles.add, pressed && canAdd && styles.pressed]}
      >
        <View style={styles.info}>
          <Text style={[font.label, rowDisabled && styles.disabledText]}>{product.name}</Text>
          <Text style={font.small}>
            {product.code} · <Text style={stockAlert && styles.danger}>{stock}</Text>
          </Text>
          {selected ? <Text style={styles.unit}>{price}</Text> : null}
        </View>
        {selected ? null : (
          <>
            <Text style={[styles.price, rowDisabled && styles.disabledPrice]}>{price}</Text>
            <View style={[styles.plus, rowDisabled && styles.plusDisabled]}>
              <Ionicons name="add" size={20} color={rowDisabled ? colors.disabled : colors.bg} />
            </View>
          </>
        )}
      </Pressable>
      {selected ? (
        <QuantityStepper
          name={product.name}
          qty={qtyInCart}
          maxQty={maxQty}
          onStep={(delta) => (delta === 1 ? onAdd(product) : onRemove(product.id))}
        />
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: space.lg },
  selected: { backgroundColor: colors.selected },
  disabledRow: { opacity: 0.62 },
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
  disabledText: { color: colors.subtle },
  danger: { color: colors.danger, ...typeface.semibold },
  price: { ...font.money, ...typeface.semibold, color: colors.accentText, maxWidth: '43%', textAlign: 'right' },
  disabledPrice: { color: colors.muted },
  unit: { ...font.money, fontSize: 13, color: colors.accentText },
  plus: { backgroundColor: colors.accent, borderRadius: radius.pill, width: 34, height: 34, justifyContent: 'center', alignItems: 'center' },
  plusDisabled: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
});
