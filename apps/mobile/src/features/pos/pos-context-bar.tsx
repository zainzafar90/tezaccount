import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { cardShadow, colors, font, radius, space, typeface } from '../../design/tokens';
import { priceListChipLabel, type PosCustomer, type PriceListSelection } from './pos-pricing';

interface PosContextBarProps {
  customer: PosCustomer | null;
  priceList: PriceListSelection;
  autoPriceListName: string | null;
  showPriceList: boolean;
  onPressCustomer: () => void;
  onPressPriceList: () => void;
}

export function PosContextBar({
  customer,
  priceList,
  autoPriceListName,
  showPriceList,
  onPressCustomer,
  onPressPriceList,
}: PosContextBarProps) {
  const customerLabel = customer ? customer.businessName : 'Walk-in';
  const tierLabel = priceListChipLabel(priceList, autoPriceListName, null);
  const tierActive = priceList.kind === 'list' || (priceList.kind === 'auto' && Boolean(autoPriceListName));

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Customer: ${customerLabel}`}
        onPress={onPressCustomer}
        style={({ pressed }) => [styles.pill, customer && styles.pillActive, pressed && styles.pressed]}
      >
        <Ionicons name="person-outline" size={15} color={customer ? colors.accentText : colors.subtle} />
        <Text numberOfLines={1} style={[styles.text, customer && styles.textActive]}>{customerLabel}</Text>
        <Ionicons name="chevron-down" size={14} color={customer ? colors.accentText : colors.muted} />
      </Pressable>
      {showPriceList ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Price list: ${tierLabel}`}
          onPress={onPressPriceList}
          style={({ pressed }) => [styles.pill, tierActive && styles.pillActive, pressed && styles.pressed]}
        >
          <Ionicons name="pricetag-outline" size={15} color={tierActive ? colors.accentText : colors.subtle} />
          <Text numberOfLines={1} style={[styles.text, tierActive && styles.textActive]}>{tierLabel}</Text>
          <Ionicons name="chevron-down" size={14} color={tierActive ? colors.accentText : colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.sm },
  pill: {
    flex: 1,
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    ...cardShadow,
    elevation: 0,
  },
  pillActive: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  pressed: { opacity: 0.78 },
  text: { ...font.small, ...typeface.medium, color: colors.text, flex: 1 },
  textActive: { color: colors.accentText },
});
