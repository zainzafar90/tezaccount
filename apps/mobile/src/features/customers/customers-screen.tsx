import { useRouter } from 'expo-router';
import { useDeferredValue, useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { isAccessFailure } from '../../core/api-error';
import { savedData } from '../../core/saved-data';
import { Button, IconButton } from '../../design/button';
import { CardBottom, CardCell, CardTop } from '../../design/card-list';
import { formatRupees } from '../../design/money';
import { type RowTone, PageHeader, QueryState, RegisterRow, SectionTitle } from '../../design/register';
import { Screen } from '../../design/screen';
import { ScreenState } from '../../design/screen-state';
import { Segments } from '../../design/segments';
import { TextField } from '../../design/text-field';
import { colors, space } from '../../design/tokens';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import { customerBalances } from '../khata/khata-balances';
import { useCustomers } from './customer.api';

type CustomerRow = ReturnType<typeof customerBalances>['customers'][number];

/* Web party money: due green, advance blue */
function rowTone(row: CustomerRow): RowTone {
  if (row.amount === 0n) {
    return 'muted';
  }

  return row.credit ? 'credit' : 'positive';
}

function CustomerBalanceRow({ row }: { row: CustomerRow }) {
  const router = useRouter();
  const { session } = useWorkspace();
  const access = accessFor(session);
  const route = access.khata ? '/customer-detail' : '/edit-customer';
  const direction = row.credit ? 'Advance' : 'Due';

  const open = () => router.push({ pathname: route, params: { customerId: row.id } });

  return (
    <RegisterRow
      title={row.businessName}
      detail={row.phone || 'No phone'}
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
  const pages = savedData(query.data, query.error)?.pages;
  const balances = useMemo(() => {
    const first = pages?.[0];

    if (!first) {
      return null;
    }

    return customerBalances({ summary: first.summary, customers: pages.flatMap((page) => page.customers) }, !khata);
  }, [pages, khata]);
  const total = pages?.[0]?.totalCustomers ?? 0;

  const refresh = () => void query.refetch();
  const loadMore = () => void query.fetchNextPage();

  return (
    <Screen>
      <View style={styles.header}>
        <PageHeader title="Customers">
          {access.newCustomer && !denied ? <Button size="sm" icon="add" label="New" onPress={() => router.push('/new-customer')} /> : null}
        </PageHeader>
        {access.khata ? <Segments options={['All customers', 'Khata']} value={mode} onChange={setMode} /> : null}
        <TextField
          hideLabel label="Search customers" icon="search" placeholder="Search name, phone or number"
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
        ListHeaderComponent={balances ? (
          <CardTop>
            <SectionTitle
              title={khata ? 'Open balances' : `${total} ${total === 1 ? 'customer' : 'customers'}`}
              detail={`${balances.label}: ${balances.amount}`}
            />
          </CardTop>
        ) : undefined}
        renderItem={({ item }) => <CardCell divider><CustomerBalanceRow row={item} /></CardCell>}
        ListEmptyComponent={balances && !query.error && !query.hasNextPage ? (
          <CardCell divider>
            <ScreenState
              icon={khata ? 'book-outline' : 'people-outline'}
              title={khata ? 'No open balances' : 'No customers found'}
              detail={q ? 'Try another name or phone number.' : undefined}
            />
          </CardCell>
        ) : undefined}
        ListFooterComponent={
          <View>
            {balances ? <CardBottom /> : null}
            <View style={styles.footer}>
              <QueryState offline={!online} cached={Boolean(balances)} busy={query.isPending} error={query.error} retry={query.isFetchNextPageError ? loadMore : refresh} />
              {online && balances && query.hasNextPage && !query.error ? (
                <Button label="Load more" tone="secondary" busy={query.isFetching} onPress={loadMore} />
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
  list: { paddingHorizontal: space.lg, paddingBottom: space.lg },
  footer: { paddingVertical: space.md, gap: space.md },
});
