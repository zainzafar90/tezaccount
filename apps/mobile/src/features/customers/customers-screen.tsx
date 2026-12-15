import { useRouter } from 'expo-router';
import { useDeferredValue, useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { isAccessFailure } from '../../core/api-error';
import { Button, IconButton } from '../../design/button';
import { formatRupees } from '../../design/money';
import { type RowTone, PageHeader, QueryState, RegisterRow, Segments } from '../../design/register';
import { Screen } from '../../design/screen';
import { ScreenState } from '../../design/screen-state';
import { SummaryCard } from '../../design/summary-card';
import { TextField } from '../../design/text-field';
import { colors, space } from '../../design/tokens';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import { customerBalances } from '../khata/khata-balances';
import { useCustomers } from './customer.api';

type CustomerRow = ReturnType<typeof customerBalances>['customers'][number];

function rowTone(row: CustomerRow): RowTone {
  if (row.amount === 0n) {
    return 'muted';
  }

  return row.credit ? 'danger' : 'money';
}

function CustomerBalanceRow({ row }: { row: CustomerRow }) {
  const router = useRouter();
  const { session } = useWorkspace();
  const access = accessFor(session);
  const direction = row.credit ? 'You owe' : 'Owes you';
  const route = access.khata ? '/customer-detail' : '/edit-customer';

  const open = () => router.push({ pathname: route, params: { customerId: row.id } });

  return (
    <RegisterRow
      title={row.businessName}
      detail={row.phone}
      amount={formatRupees(row.amount)}
      caption={row.amount === 0n ? 'Settled' : direction}
      tone={rowTone(row)}
      onPress={access.khata || access.editCustomer ? open : undefined}
    />
  );
}

export function CustomersScreen() {
  const router = useRouter();
  const { session, online } = useWorkspace();
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState('All customers');
  const q = useDeferredValue(search.trim());
  const access = accessFor(session);
  const khata = mode === 'Khata' && access.khata;
  const query = useCustomers(q, khata);
  const denied = isAccessFailure(query.error);
  const pages = online && !denied ? query.data?.pages : undefined;
  const balances = useMemo(() => {
    const first = pages?.[0];

    if (!first) {
      return null;
    }

    return customerBalances({ summary: first.summary, customers: pages.flatMap((page) => page.customers) }, !khata);
  }, [pages, khata]);

  const refresh = () => void query.refetch();
  const loadMore = () => void query.fetchNextPage();

  return (
    <Screen>
      <View style={styles.header}>
        <PageHeader title="Customers">
          {access.newCustomer && !denied ? (
            <Button label="New customer" icon="add" tone="secondary" onPress={() => router.push('/new-customer')} />
          ) : null}
        </PageHeader>
        {access.khata ? <Segments options={['All customers', 'Khata']} value={mode} onChange={setMode} /> : null}
        <TextField
          hideLabel label="Search customers" icon="search" placeholder="Name, phone or number"
          value={search} onChangeText={setSearch} autoCorrect={false} maxLength={120} returnKeyType="search"
          trailing={search ? <IconButton icon="close-circle" label="Clear search" onPress={() => setSearch('')} /> : null}
        />
      </View>
      <FlatList
        data={balances?.customers}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.list}
        refreshControl={online ? <RefreshControl refreshing={query.isRefetching} onRefresh={refresh} tintColor={colors.accent} /> : undefined}
        ListHeaderComponent={balances && balances.customers.length > 0 ? (
          <SummaryCard
            label={balances.label}
            amount={balances.amount}
            credit={balances.credit}
            detail={balances.mixed ? 'Net balance after customer credit' : undefined}
          />
        ) : undefined}
        renderItem={({ item }) => <CustomerBalanceRow row={item} />}
        ListEmptyComponent={balances && !query.error && !query.hasNextPage ? (
          <ScreenState
            icon={khata ? 'book-outline' : 'people-outline'}
            title={khata ? 'No open balances' : 'No customers found'}
            detail={q ? 'Try another name or phone number.' : undefined}
          />
        ) : undefined}
        ListFooterComponent={
          <View style={styles.footer}>
            <QueryState offline={!online} busy={query.isPending} error={query.error} retry={query.isFetchNextPageError ? loadMore : refresh} />
            {balances && query.hasNextPage && !query.error ? (
              <Button label="Load more" tone="secondary" busy={query.isFetching} onPress={loadMore} />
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
