import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { IconButton } from '../../design/button';
import { CardBottom, CardCell, CardTop } from '../../design/card-list';
import { formatRupees } from '../../design/money';
import { colors, font, radius, space, typeface } from '../../design/tokens';
import type { CartLine } from '../pos/pos-cart';
import { ProductRow } from '../pos/product-row';
import { filterFamilyMembers, type CatalogFamilyGroup } from './catalog-families';
import type { CatalogProduct } from './catalog.types';

interface FamilyRowProps {
  family: CatalogFamilyGroup;
  cartQty: number;
  onPress: (family: CatalogFamilyGroup) => void;
}

interface FamilyPickerSheetProps {
  family: CatalogFamilyGroup | null;
  qtyById: ReadonlyMap<string, number>;
  pricedById?: ReadonlyMap<string, CartLine>;
  onAdd: (product: CatalogProduct) => void;
  onRemove: (productId: string) => void;
  onClose: () => void;
}

function priceRangeLabel(family: CatalogFamilyGroup): string {
  const minLabel = formatRupees(family.minPriceMinor);

  if (family.minPriceMinor === family.maxPriceMinor) {
    return minLabel;
  }

  const maxLabel = formatRupees(family.maxPriceMinor).replace(/^PKR\s+/, '');

  return `${minLabel} – ${maxLabel}`;
}

export function FamilyRow({ family, cartQty, onPress }: FamilyRowProps) {
  const axisSummary = family.options.map((o) => o.name).join(' × ');
  const outOfStock = !family.hasAvailable;
  const prefix = [`${family.members.length} options`, axisSummary].filter(Boolean).join(' · ');
  const stockText = outOfStock ? 'Out of stock' : `${family.totalStock} in stock`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${family.name}, ${family.members.length} options, ${stockText}`}
      onPress={() => onPress(family)}
      style={({ pressed }) => [styles.row, outOfStock && styles.rowMuted, pressed && styles.pressed]}
    >
      <View style={styles.rowBody}>
        <View style={styles.topLine}>
          <Text style={[styles.name, outOfStock && styles.mutedText]} numberOfLines={2}>{family.name}</Text>
          {cartQty > 0 ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{cartQty} in cart</Text>
            </View>
          ) : null}
        </View>
        <Text style={font.small} numberOfLines={1}>{prefix}</Text>
        <View style={styles.bottomLine}>
          <Text style={[styles.price, outOfStock && styles.mutedPrice]}>{priceRangeLabel(family)}</Text>
          <Text style={[font.small, outOfStock && styles.outOfStock]}> · {stockText}</Text>
        </View>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
  );
}

export function FamilyPickerSheet({ family, qtyById, pricedById, onAdd, onRemove, onClose }: FamilyPickerSheetProps) {
  const [selection, setSelection] = useState<{ familyId: string; chips: Record<string, string> }>({ familyId: '', chips: {} });
  const selected = useMemo(
    () => (family && selection.familyId === family.id ? selection.chips : {}),
    [family, selection]
  );
  const visible = useMemo(
    () => (family ? filterFamilyMembers(family.members, selected) : []),
    [family, selected]
  );

  function handleClose() {
    setSelection({ familyId: '', chips: {} });
    onClose();
  }

  function toggleChip(optionName: string, value: string) {
    if (!family) {
      return;
    }

    setSelection((prev) => {
      const base = prev.familyId === family.id ? prev.chips : {};

      return { familyId: family.id, chips: { ...base, [optionName]: base[optionName] === value ? '' : value } };
    });
  }

  return (
    <Modal visible={Boolean(family)} animationType="slide" presentationStyle="pageSheet" onRequestClose={handleClose}>
      {family ? (
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <View style={styles.rowBody}>
              <Text style={font.title} numberOfLines={1}>{family.name}</Text>
              <Text style={font.small}>{priceRangeLabel(family)} · {family.members.length} SKUs</Text>
            </View>
            <IconButton icon="close" label="Close family picker" onPress={handleClose} />
          </View>

          {family.options.length > 0 ? (
            <View style={styles.filters}>
              {family.options.map((axis) => (
                <View key={axis.name} style={styles.axisRow}>
                  <Text style={styles.axisLabel}>{axis.name}</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                    {axis.values.map((val) => {
                      const active = selected[axis.name] === val;

                      return (
                        <Pressable
                          key={val}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          onPress={() => toggleChip(axis.name, val)}
                          style={[styles.chip, active && styles.chipActive]}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>{val}</Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
              ))}
            </View>
          ) : null}

          <FlatList
            data={visible}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.list}
            ListHeaderComponent={visible.length ? <CardTop /> : undefined}
            ListFooterComponent={visible.length ? <CardBottom /> : undefined}
            renderItem={({ item, index }) => (
              <CardCell divider={index > 0}>
                <ProductRow
                  product={item}
                  qtyInCart={qtyById.get(item.id) ?? 0}
                  displayPriceMinor={pricedById?.get(item.id)?.unitPriceMinor}
                  displayDiscountBps={pricedById?.get(item.id)?.itemDiscountBps}
                  onAdd={onAdd}
                  onRemove={onRemove}
                />
              </CardCell>
            )}
          />
        </View>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.md },
  rowMuted: { opacity: 0.62 },
  pressed: { backgroundColor: colors.surface },
  rowBody: { flex: 1, minWidth: 0, gap: 3 },
  topLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  bottomLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline' },
  name: { flex: 1, fontSize: 15, color: colors.text, ...typeface.semibold },
  mutedText: { color: colors.subtle },
  outOfStock: { color: colors.danger, ...typeface.semibold },
  price: { fontSize: 13, color: colors.accentText, ...typeface.semibold, fontVariant: ['tabular-nums'] },
  mutedPrice: { color: colors.muted },
  badge: { borderRadius: radius.pill, backgroundColor: colors.accentSoft, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { fontSize: 11, color: colors.accent, ...typeface.semibold },
  sheet: { flex: 1, backgroundColor: colors.canvas },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.lg, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg },
  filters: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.md, backgroundColor: colors.bg, borderBottomWidth: 1, borderBottomColor: colors.border },
  axisRow: { gap: 4 },
  axisLabel: { fontSize: 12, color: colors.subtle, ...typeface.semibold },
  chips: { gap: space.xs },
  chip: { borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, paddingHorizontal: 12, paddingVertical: 6 },
  chipActive: { borderColor: colors.inverted, backgroundColor: colors.inverted },
  chipText: { fontSize: 13, color: colors.text, ...typeface.medium },
  chipTextActive: { color: colors.bg },
  list: { padding: space.lg },
});
