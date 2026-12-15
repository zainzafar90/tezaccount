import { useDeferredValue, useState, type ReactNode } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { Button, IconButton } from '../../design/button';
import { formatRupees } from '../../design/money';
import { PageHeader, QueryState, RegisterRow } from '../../design/register';
import { Screen } from '../../design/screen';
import { ScreenState } from '../../design/screen-state';
import { SummaryCard } from '../../design/summary-card';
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

export function PurchaseList({ title, placeholder, action, children, tabs, tab, status, supplierId, onSelect, clearSupplier }: PurchaseListProps) {
  const [input, setInput] = useState('');
  const search = useDeferredValue(input.trim());
  const { rows, first, query, online, error, denied } = usePurchaseRegister({ tab, search, status, supplierId });
  const balance = first?.payable;
  const filtered = search || supplierId || (status && status !== 'All');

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
          <Button label={rows[0]?.title ?? 'Selected supplier'} icon="close-circle-outline" tone="quiet" onPress={clearSupplier} />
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
        ListHeaderComponent={balance !== undefined && rows.length > 0 ? (
          <SummaryCard
            amount={formatRupees(balance < 0n ? -balance : balance)}
            credit={balance > 0n}
            label={balance < 0n ? 'Supplier credit' : 'You owe suppliers'}
            detail={`${first?.total} ${first?.total === 1 ? 'supplier' : 'suppliers'}${search ? ' matching your search' : ''}`}
          />
        ) : undefined}
        keyExtractor={(entry) => entry.id}
        renderItem={({ item }) => (
          <RegisterRow {...item} onPress={onSelect ? () => onSelect(item.id) : undefined} />
        )}
        ListEmptyComponent={first && !error ? (
          <ScreenState icon="file-tray-outline" title={filtered ? 'No matches' : `No ${tab} yet`} detail={filtered ? 'Try another search or filter.' : undefined} />
        ) : undefined}
        ListFooterComponent={
          <View style={styles.footer}>
            <QueryState
              error={error}
              busy={query.isPending || (Boolean(error) && query.isFetching)}
              offline={!online}
              retry={retry}
            />
            {first && query.hasNextPage && !error ? (
              <Button tone="secondary" label="Load more" busy={query.isFetching} onPress={loadMore} />
            ) : null}
          </View>
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: space.lg },
  header: { gap: space.md, padding: space.lg },
  footer: { paddingVertical: space.lg },
});
