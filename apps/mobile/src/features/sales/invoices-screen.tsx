import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDeferredValue, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { z } from 'zod';
import { isAccessFailure } from '../../core/api-error';
import { Button, IconButton } from '../../design/button';
import { formatRupees } from '../../design/money';
import { PageHeader, QueryState, Segments } from '../../design/register';
import { Screen } from '../../design/screen';
import { ScreenState } from '../../design/screen-state';
import { SummaryCard } from '../../design/summary-card';
import { TextField } from '../../design/text-field';
import { colors, space } from '../../design/tokens';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import { SalesDocumentRow } from './sales-row';
import { useSalesRegister } from './sales.api';

export function InvoicesScreen() {
  const router = useRouter();
  const { session, online } = useWorkspace();
  const { customerId, tab } = useLocalSearchParams<{ customerId?: string; tab?: string }>();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All');
  const q = useDeferredValue(search.trim());
  const access = accessFor(session);
  const receipts = access.receipts && (tab === 'receipts' || !access.invoices);
  const filterId = z.string().uuid().safeParse(customerId).data;
  const query = useSalesRegister({
    kind: receipts ? 'receipts' : 'invoices',
    customerId: filterId,
    q,
    status: receipts ? undefined : status,
  });
  const visible = online && !isAccessFailure(query.error) && (!query.error || query.isFetchNextPageError);
  const first = visible ? query.data?.pages[0] : undefined;
  const rows = first ? query.data?.pages.flatMap((page) => page.items) : [];
  const title = access.invoices ? 'Invoices' : 'Receipts';
  const showSummary = first && first.count > 0 && (receipts || status !== 'Paid');

  const refresh = () => void query.refetch();
  const loadMore = () => void query.fetchNextPage();
  const changeTab = (choice: string) => {
    router.setParams({ tab: choice.toLowerCase() });
    setSearch('');
  };
  const startInvoice = () => router.push(filterId ? { pathname: '/new-invoice', params: { customerId: filterId } } : '/new-invoice');

  return (
    <Screen>
      <View style={styles.header}>
        <PageHeader title={title} back={Boolean(filterId)}>
          {access.newInvoice && !receipts ? (
            <Button tone="secondary" icon="add" label="New invoice" onPress={startInvoice} />
          ) : null}
        </PageHeader>
        {access.invoices && access.receipts ? (
          <Segments options={['Invoices', 'Receipts']} value={receipts ? 'Receipts' : 'Invoices'} onChange={changeTab} />
        ) : null}
        {filterId ? (
          <Button
            label={rows?.[0]?.customerName ?? 'This customer'}
            tone="quiet"
            icon="close-circle-outline"
            onPress={() => router.setParams({ customerId: '' })}
          />
        ) : null}
        <TextField
          hideLabel icon="search" label="Search number or customer" placeholder="Number or customer"
          autoCorrect={false} returnKeyType="search" maxLength={120} value={search} onChangeText={setSearch}
          trailing={search ? <IconButton label="Clear search" icon="close-circle" onPress={() => setSearch('')} /> : null}
        />
        {!receipts ? <Segments options={['All', 'Open', 'Paid']} value={status} onChange={setStatus} /> : null}
      </View>
      <FlatList
        data={rows}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={online ? (
          <RefreshControl refreshing={query.isRefetching} onRefresh={refresh} tintColor={colors.accent} />
        ) : undefined}
        ListHeaderComponent={showSummary ? (
          <SummaryCard label={receipts ? 'Total collected' : 'Open balance'} amount={formatRupees(first.amount)} />
        ) : undefined}
        renderItem={({ item }) => <SalesDocumentRow item={item} />}
        ListEmptyComponent={first && !query.error ? (
          <ScreenState
            icon="receipt-outline"
            title={receipts ? 'No receipts' : 'No sales invoices'}
            detail={q || filterId || (!receipts && status !== 'All') ? 'Try another search or filter.' : undefined}
          />
        ) : undefined}
        ListFooterComponent={
          <View style={styles.footer}>
            <QueryState
              offline={!online}
              busy={query.isPending}
              error={query.error}
              retry={query.isFetchNextPageError ? loadMore : refresh}
            />
            {first && query.hasNextPage && !query.error ? (
              <Button label="Load more" tone="secondary" busy={query.isFetchingNextPage} onPress={loadMore} />
            ) : null}
          </View>
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: space.md, padding: space.lg },
  list: { paddingHorizontal: space.lg },
  footer: { paddingVertical: space.lg },
});
