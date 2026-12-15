import { useMemo } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { formatMajorRupees } from '../../design/money';
import { Screen } from '../../design/screen';
import { colors, font, radius, space } from '../../design/tokens';
import { useWorkspace } from '../auth/workspace-context';
import { useKhataOverview } from './khata.api';

export function KhataScreen() {
  const { organization } = useWorkspace();
  const khata = useKhataOverview(organization.id);
  const owing = useMemo(
    () => (khata.data?.customers ?? []).filter((c) => c.openReceivable > 0).sort((a, b) => b.openReceivable - a.openReceivable),
    [khata.data]
  );

  return (
    <Screen>
      <FlatList
        data={owing}
        keyExtractor={(customer) => customer.id}
        refreshControl={<RefreshControl refreshing={khata.isRefetching} onRefresh={() => void khata.refetch()} tintColor={colors.accent} />}
        contentContainerStyle={styles.body}
        ListHeaderComponent={
          <View style={styles.head}>
            <Text style={font.title}>Khata</Text>
            {khata.error ? <Text style={styles.warn}>Khata needs a connection. {khata.error.message}</Text> : null}
            <View style={styles.card}>
              <Text style={font.small}>You will get</Text>
              <Text style={styles.total}>{khata.data ? formatMajorRupees(khata.data.summary.youWillGet) : '…'}</Text>
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.row}>
            <View style={styles.info}>
              <Text style={styles.name} numberOfLines={1}>{item.businessName}</Text>
              {item.phone ? <Text style={font.small}>{item.phone}</Text> : null}
            </View>
            <Text style={styles.amount}>{formatMajorRupees(item.openReceivable)}</Text>
          </View>
        )}
        ListEmptyComponent={khata.isPending ? undefined : <Text style={font.small}>Nobody owes you right now.</Text>}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { padding: space.lg },
  head: { gap: space.md, marginBottom: space.sm },
  warn: { backgroundColor: colors.warnSoft, color: colors.warn, padding: space.md, borderRadius: radius.md, fontSize: 14 },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space.lg, gap: space.xs },
  total: { fontSize: 28, fontWeight: '800', color: colors.danger, fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  info: { flex: 1, gap: 2 },
  name: { fontSize: 15, fontWeight: '600', color: colors.text },
  amount: { fontSize: 15, fontWeight: '700', color: colors.danger, fontVariant: ['tabular-nums'] },
});
