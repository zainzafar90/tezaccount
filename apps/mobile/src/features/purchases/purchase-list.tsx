import { useDeferredValue, useState, type ReactNode } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { Button, IconButton } from '../../design/button';
import { formatRupees } from '../../design/money';
import { CardBottom, CardCell, CardTop } from '../../design/card-list';
import { PageHeader, QueryState, RegisterRow, SectionTitle } from '../../design/register';
import { Screen } from '../../design/screen';
import { ScreenState } from '../../design/screen-state';
import { TextField } from '../../design/text-field';
import { colors, space } from '../../design/tokens';
import type { PurchaseFilters } from './purchase-path';
import { usePurchaseRegister } from './purchases.api';

interface PurchaseListProps extends Omit<PurchaseFilters, 'search'> {
  title: string;
  placeholder: string;
  action?: ReactNode;
  children?: ReactNode;
  tabs?: ReactNode;
  onSelect?: (id: string) => void;
  clearSupplier?: () => void;
}

function balanceLine(balance?: bigint) {
  if (balance === undefined) {
    return undefined;
  }

  return balance < 0n ? `Supplier credit: ${formatRupees(-balance)}` : `To pay: ${formatRupees(balance)}`;
}

export function PurchaseList({ title, placeholder, action, children, tabs, tab, status, supplierId, onSelect, clearSupplier }: PurchaseListProps) {
  const [input, setInput] = useState('');
  const search = useDeferredValue(input.trim());
  const { rows, first, query, online, error, denied } = usePurchaseRegister({ tab, search, status, supplierId });
  const balance = first?.payable;
  const filtered = search || supplierId || (status && status !== 'All');
  const noun = { suppliers: 'supplier', bills: 'bill', payments: 'payment' }[tab];

  const refresh = () => void query.refetch();
  const loadMore = () => void query.fetchNextPage();
  const retry = query.isFetchNextPageError ? loadMore : refresh;

  if (denied) {
    return (
      <Screen edges={['top', 'bottom']}>
        <View style={styles.header}>
          <PageHeader title={title} back />
          <QueryState error={error} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.header}>
        <PageHeader title={title} back>{action}</PageHeader>
        {tabs}
        {supplierId && clearSupplier ? (
          <Button size="sm" tone="secondary" label={rows[0]?.title ?? 'Selected supplier'} icon="close" onPress={clearSupplier} style={styles.chip} />
        ) : null}
        <TextField
          hideLabel
          label={placeholder}
          placeholder={placeholder}
          icon="search"
          autoCorrect={false}
          value={input}
          onChangeText={setInput}
          maxLength={120}
          returnKeyType="search"
          trailing={input ? <IconButton label="Clear search" icon="close-circle" onPress={() => setInput('')} /> : null}
        />
        {children}
      </View>
      <FlatList
        data={rows}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={online ? (
          <RefreshControl refreshing={query.isRefetching} onRefresh={refresh} tintColor={colors.accent} />
        ) : undefined}
        ListHeaderComponent={first ? (
          <CardTop>
            <SectionTitle title={`${first.total} ${first.total === 1 ? noun : `${noun}s`}`} detail={balanceLine(balance)} />
          </CardTop>
        ) : undefined}
        keyExtractor={(entry) => entry.id}
        renderItem={({ item }) => (
          <CardCell divider><RegisterRow {...item} onPress={onSelect ? () => onSelect(item.id) : undefined} /></CardCell>
        )}
        ListEmptyComponent={first && !error ? (
          <CardCell divider>
            <ScreenState icon="file-tray-outline" title={filtered ? 'No matches' : `No ${tab} yet`} detail={filtered ? 'Try another search or filter.' : undefined} />
          </CardCell>
        ) : undefined}
        ListFooterComponent={
          <View>
            {first ? <CardBottom /> : null}
            <View style={styles.footer}>
              <QueryState error={error} busy={query.isPending || (Boolean(error) && query.isFetching)} offline={!online} cached={Boolean(first)} retry={retry} />
              {online && first && query.hasNextPage && !error ? (
                <Button tone="secondary" label="Load more" busy={query.isFetching} onPress={loadMore} />
              ) : null}
            </View>
          </View>
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: space.lg, paddingBottom: space.lg },
  header: { gap: space.md, paddingHorizontal: space.lg, paddingBottom: space.md },
  chip: { alignSelf: 'flex-start' },
  footer: { paddingVertical: space.md, gap: space.md },
});
