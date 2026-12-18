import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDeferredValue, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import { ApiError, isAccessFailure } from '../../core/api-error';
import { savedData } from '../../core/saved-data';
import { Button, IconButton } from '../../design/button';
import { Card } from '../../design/card';
import { CardBottom, CardCell, CardTop } from '../../design/card-list';
import { PageHeader, QueryState, RegisterRow } from '../../design/register';
import { Screen } from '../../design/screen';
import { ScreenState } from '../../design/screen-state';
import { Segments } from '../../design/segments';
import { StatusBadge } from '../../design/status-badge';
import { TextField } from '../../design/text-field';
import { colors, font, space } from '../../design/tokens';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import {
  formatCatalogDecimal,
  priceListBadge,
  priceListCountsLabel,
  priceListRateDetail,
  type PriceListCustomerRow,
  type PriceListProductRow,
} from './price-lists-register';
import { usePriceListCustomers, usePriceListDetail, usePriceListRates } from './price-lists.api';

type Tab = 'Rates' | 'Customers';
const TABS: readonly Tab[] = ['Rates', 'Customers'];
const validId = z.string().uuid();

function emptyCopy(tab: Tab, searching: boolean, isDefault: boolean) {
  if (searching) {
    return { title: 'No matches found', detail: 'Try a different search.' };
  }

  if (tab === 'Rates') {
    return {
      title: 'No custom rates',
      detail: 'All products use standard catalog prices unless custom rates are added on the web.',
    };
  }

  if (isDefault) {
    return {
      title: 'No assigned customers',
      detail: 'This is the default price list, so it applies automatically to customers without another tier.',
    };
  }

  return {
    title: 'No assigned customers',
    detail: 'Assign customers to this price list in the web app.',
  };
}

type DetailRow = PriceListProductRow | PriceListCustomerRow;

function visibleRows(denied: boolean, tab: Tab, rates: PriceListProductRow[], customers: PriceListCustomerRow[]): DetailRow[] {
  if (denied) {
    return [];
  }

  return tab === 'Rates' ? rates : customers;
}

export function PriceListDetailScreen() {
  const router = useRouter();
  const { session, online } = useWorkspace();
  const access = accessFor(session);
  const { priceListId = '', name } = useLocalSearchParams<{ priceListId?: string; name?: string }>();
  const [tab, setTab] = useState<Tab>('Rates');
  const [search, setSearch] = useState('');
  const deferred = useDeferredValue(search);
  const detail = usePriceListDetail(priceListId);
  const rates = usePriceListRates(priceListId, deferred, tab === 'Rates');
  const customers = usePriceListCustomers(priceListId, deferred, tab === 'Customers');
  const info = savedData(detail.data, detail.error);
  const ratePages = savedData(rates.data, rates.error);
  const customerPages = savedData(customers.data, customers.error);
  const rateItems: PriceListProductRow[] = ratePages?.pages.flatMap((page) => page.products) ?? [];
  const customerItems: PriceListCustomerRow[] = customerPages?.pages.flatMap((page) => page.customers) ?? [];
  const activeQuery = tab === 'Rates' ? rates : customers;
  const activeCached = tab === 'Rates' ? Boolean(ratePages) : Boolean(customerPages);
  const denied = isAccessFailure(activeQuery.error) || isAccessFailure(detail.error);
  const rows = visibleRows(denied, tab, rateItems, customerItems);
  const canOpenCustomer = access.customers && access.khata;
  const heading = info?.name ?? (typeof name === 'string' && name.trim() ? name : 'Price List');
  const empty = emptyCopy(tab, Boolean(deferred.trim()), Boolean(info?.isDefault));
  const missing = !validId.safeParse(priceListId).success || (detail.error instanceof ApiError && detail.error.status === 404);

  const refresh = () => {
    void detail.refetch();
    void activeQuery.refetch();
  };

  const switchTab = (next: string) => {
    setTab(next === 'Customers' ? 'Customers' : 'Rates');
    setSearch('');
  };

  if (missing) {
    return (
      <Screen>
        <View style={styles.header}><PageHeader title={heading} back /></View>
        <ScreenState icon="pricetags-outline" title="Price list not found" detail="This price list may have been removed." />
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.header}>
        <PageHeader title={heading} back />
        {info ? (
          <Card>
            <View style={styles.summary}>
              <View style={styles.meta}>
                <Text style={font.label}>{priceListCountsLabel(info.productCount, info.customerCount)}</Text>
                {info.description?.trim() ? <Text style={font.small}>{info.description.trim()}</Text> : null}
                <Text style={font.small}>View-only on mobile · edit rates or customers in the web app</Text>
              </View>
              <StatusBadge {...priceListBadge(info)} />
            </View>
          </Card>
        ) : null}
        <Segments options={TABS} value={tab} onChange={switchTab} />
        <TextField
          label={tab === 'Rates' ? 'Search custom product rates' : 'Search assigned customers'}
          hideLabel
          icon="search"
          value={search}
          onChangeText={setSearch}
          placeholder={tab === 'Rates' ? 'Search product name or code' : 'Search customer name or account'}
          autoCorrect={false}
          trailing={search ? <IconButton icon="close-circle" label="Clear search" onPress={() => setSearch('')} /> : null}
        />
      </View>
      <FlatList
        data={rows}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={online ? <RefreshControl refreshing={activeQuery.isRefetching || detail.isRefetching} onRefresh={refresh} tintColor={colors.accent} /> : undefined}
        ListHeaderComponent={rows.length ? <CardTop /> : undefined}
        renderItem={({ item, index }) => (
          <CardCell divider={index > 0}>
            {'salePrice' in item ? (
              <RegisterRow
                title={item.name}
                detail={priceListRateDetail(item)}
                amount={item.customPrice ? formatCatalogDecimal(item.customPrice) : formatCatalogDecimal(item.salePrice)}
                tone="positive"
              />
            ) : (
              <RegisterRow
                title={item.name}
                detail={item.accountNumber}
                onPress={canOpenCustomer ? () => router.push({ pathname: '/customer-detail', params: { customerId: item.id } }) : undefined}
              />
            )}
          </CardCell>
        )}
        ListEmptyComponent={!activeQuery.error && !activeQuery.isPending && online ? (
          <ScreenState
            icon={tab === 'Rates' ? 'pricetag-outline' : 'people-outline'}
            title={empty.title}
            detail={empty.detail}
          />
        ) : undefined}
        ListFooterComponent={
          <View style={styles.footer}>
            {rows.length ? <CardBottom /> : null}
            <QueryState
              busy={activeQuery.isPending}
              error={activeQuery.error}
              offline={!online}
              cached={activeCached}
              retry={() => void activeQuery.refetch()}
            />
            {online && activeQuery.hasNextPage && !denied ? (
              <Button label="Load more" tone="secondary" busy={activeQuery.isFetchingNextPage} onPress={() => void activeQuery.fetchNextPage()} />
            ) : null}
          </View>
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.md },
  summary: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, padding: space.lg },
  meta: { flex: 1, minWidth: 0, gap: 2 },
  list: { paddingHorizontal: space.lg, paddingBottom: space.xl },
  footer: { gap: space.md },
});
