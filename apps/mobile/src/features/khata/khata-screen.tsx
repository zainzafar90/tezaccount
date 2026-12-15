import { useMemo } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Button, IconButton } from '../../design/button';
import { formatRupees } from '../../design/money';
import { Screen } from '../../design/screen';
import { Notice, ScreenState } from '../../design/screen-state';
import { SummaryCard } from '../../design/summary-card';
import { colors, font, space } from '../../design/tokens';
import { useWorkspace } from '../auth/workspace-context';
import { customerBalances } from './khata-balances';
import { useKhataOverview } from './khata.api';

export function KhataScreen() {
  const { organization } = useWorkspace();
  const khata = useKhataOverview(organization.id);
  const balances = useMemo(() => khata.data && customerBalances(khata.data), [khata.data]);

  const refresh = () => void khata.refetch();

  return (
    <Screen>
      <FlatList
        data={balances?.customers}
        keyExtractor={(customer) => customer.id}
        refreshControl={<RefreshControl refreshing={khata.isRefetching} onRefresh={refresh} tintColor={colors.accent} />}
        contentContainerStyle={styles.body}
        ListHeaderComponent={
          <View style={styles.head}>
            <View style={styles.header}>
              <Text accessibilityRole="header" style={font.title}>Khata</Text>
              <IconButton icon="refresh" label="Refresh balances" onPress={refresh} disabled={khata.isFetching} />
            </View>
            {balances && khata.error ? <Notice message="Can’t refresh Khata. Showing the last balances we loaded." /> : null}
            {balances ? (
              <>
                <SummaryCard
                  label={balances.label}
                  credit={balances.credit}
                  amount={balances.amount}
                  detail={balances.mixed ? 'Net balance after customer credit' : undefined}
                />
                <Text style={font.heading} accessibilityRole="header">Open balances · {balances.customers.length}</Text>
              </>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.row} accessible>
            <View style={styles.info}>
              <Text style={font.label}>{item.businessName}</Text>
              {item.phone ? <Text style={font.small}>{item.phone}</Text> : null}
            </View>
            <View style={styles.balance}>
              <Text style={[styles.amount, item.credit && styles.credit]}>{formatRupees(item.amount)}</Text>
              <Text style={[styles.direction, item.credit && styles.credit]}>{item.credit ? 'You owe' : 'Owes you'}</Text>
            </View>
          </View>
        )}
        ListEmptyComponent={
          <View>
            {balances ? <ScreenState icon="checkmark-circle-outline" title="All settled" detail="No open customer balances." /> : null}
            {khata.isPending ? <ScreenState busy title="Loading balances…" /> : null}
            {!balances && khata.error ? (
              <ScreenState icon="cloud-offline-outline" title="Can’t load Khata" detail="Check your connection and try again.">
                <Button label="Retry" tone="secondary" onPress={refresh} busy={khata.isFetching} />
              </ScreenState>
            ) : null}
          </View>
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { padding: space.lg },
  head: { gap: space.lg, paddingBottom: space.xs },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  info: { flexGrow: 1, flexBasis: '45%', gap: space.xs },
  balance: { marginLeft: 'auto', gap: space.xs },
  amount: { ...font.money, textAlign: 'right', color: colors.accentText },
  direction: { ...font.small, textAlign: 'right', color: colors.accentText },
  credit: { color: colors.danger },
});
