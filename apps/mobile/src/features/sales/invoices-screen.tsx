import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDeferredValue, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { z } from 'zod';
import { savedData } from '../../core/saved-data';
import { Button, IconButton } from '../../design/button';
import { CardBottom, CardCell, CardTop } from '../../design/card-list';
import { formatRupees } from '../../design/money';
import { PageHeader, QueryState, SectionTitle } from '../../design/register';
import { Screen } from '../../design/screen';
import { ScreenState } from '../../design/screen-state';
import { FilterChips, Segments } from '../../design/segments';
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
  const query = useSalesRegister({ kind: receipts ? 'receipts' : 'invoices', customerId: filterId, q, status: receipts ? undefined : status });
  const pages = savedData(query.data, query.error)?.pages;
  const first = pages?.[0];
  const rows = pages?.flatMap((page) => page.items) ?? [];
  const title = access.invoices ? 'Sales Invoices' : 'Receipts';
  const showSummary = first && first.count > 0 && (receipts || (status !== 'Paid' && status !== 'Credits'));
  const statusFilters = access.salesCredits ? ['All', 'Open', 'Paid', 'Credits'] : ['All', 'Open', 'Paid'];
  const summary = receipts ? 'collected' : 'still to collect';

  const refresh = () => void query.refetch();
  const loadMore = () => void query.fetchNextPage();
  const changeTab = (choice: string) => {
    router.setParams({ tab: choice === 'Receipts' ? 'receipts' : 'invoices' });
    setSearch('');
  };
  const startInvoice = () => router.push(filterId ? { pathname: '/new-invoice', params: { customerId: filterId } } : '/new-invoice');

  return (
    <Screen>
      <View style={styles.header}>
        <PageHeader title={title} back={Boolean(filterId)}>
          {access.newInvoice && !receipts ? <Button size="sm" icon="add" label="New" onPress={startInvoice} /> : null}
        </PageHeader>
        {access.invoices && access.receipts ? (
          <Segments options={['Invoices', 'Receipts']} value={receipts ? 'Receipts' : 'Invoices'} onChange={changeTab} />
        ) : null}
        {filterId ? (
          <Button
            size="sm"
            tone="secondary"
            label={rows?.[0]?.customerName ?? 'This customer'}
            icon="close"
            onPress={() => router.setParams({ customerId: '' })}
            style={styles.filter}
          />
        ) : null}
        <TextField
          hideLabel icon="search" label="Search number or customer" placeholder="Search number or customer"
          autoCorrect={false} returnKeyType="search" maxLength={120} value={search} onChangeText={setSearch}
          trailing={search ? <IconButton label="Clear search" icon="close-circle" onPress={() => setSearch('')} /> : null}
        />
        {!receipts ? <FilterChips options={statusFilters} value={status} onChange={setStatus} /> : null}
      </View>
      <FlatList
        data={rows}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={online ? <RefreshControl refreshing={query.isRefetching} onRefresh={refresh} tintColor={colors.accent} /> : undefined}
        ListHeaderComponent={first ? (
          <CardTop>
            <SectionTitle
              title={`${first.count} ${receipts ? 'receipts' : 'invoices'}`}
              detail={showSummary ? `${formatRupees(first.amount)} ${summary}` : undefined}
            />
          </CardTop>
        ) : undefined}
        renderItem={({ item }) => <CardCell divider><SalesDocumentRow item={item} /></CardCell>}
        ListEmptyComponent={first && !query.error ? (
          <CardCell divider>
            <ScreenState
              icon="receipt-outline"
              title={receipts ? 'No receipts' : 'No sales invoices'}
              detail={q || filterId || (!receipts && status !== 'All') ? 'Try another search or filter.' : undefined}
            />
          </CardCell>
        ) : undefined}
        ListFooterComponent={
          <View>
            {first ? <CardBottom /> : null}
            <View style={styles.footer}>
              <QueryState offline={!online} cached={Boolean(first)} busy={query.isPending} error={query.error} retry={query.isFetchNextPageError ? loadMore : refresh} />
              {online && first && query.hasNextPage && !query.error ? (
                <Button label="Load more" tone="secondary" busy={query.isFetchingNextPage} onPress={loadMore} />
              ) : null}
            </View>
          </View>
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: space.md, paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.md },
  filter: { alignSelf: 'flex-start' },
  list: { paddingHorizontal: space.lg, paddingBottom: space.lg },
  footer: { paddingVertical: space.md, gap: space.md },
});
