import { StyleSheet, Text, View } from 'react-native';
import { formatRupees } from '../../design/money';
import { colors, font, space, typeface } from '../../design/tokens';
import type { CartLine } from './pos-cart';
import { QuantityStepper } from './quantity-stepper';
import { unitPriceLabel } from './unit-price';

interface CartLineRowProps {
  line: CartLine;
  lineTotalMinor: string;
  maxQty?: number;
  onStep: (productId: string, delta: 1 | -1) => void;
}

export function CartLineRow({ line, lineTotalMinor, maxQty, onStep }: CartLineRowProps) {
  return (
    <View style={styles.row}>
      <View style={styles.pair}>
        <Text style={styles.name}>{line.name}</Text>
        <Text style={styles.total}>{formatRupees(lineTotalMinor)}</Text>
      </View>
      <View style={styles.pair}>
        <Text style={[styles.unit, line.itemDiscountBps > 0 && styles.discount]}>
          {unitPriceLabel(line.unitPriceMinor, line.itemDiscountBps)}
        </Text>
        <QuantityStepper name={line.name} qty={line.qty} maxQty={maxQty} onStep={(delta) => onStep(line.productId, delta)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.xs },
  pair: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  name: { ...font.label, flexBasis: '45%', flexGrow: 1 },
  total: { ...font.money, textAlign: 'right', marginLeft: 'auto' },
  unit: { ...font.small, flex: 1 },
  discount: { ...typeface.semibold, color: colors.accentText },
});
