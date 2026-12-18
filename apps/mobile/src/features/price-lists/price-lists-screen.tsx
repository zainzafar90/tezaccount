import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { useDeferredValue, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { isAccessFailure, logFailure } from '../../core/api-error';
import { savedData } from '../../core/saved-data';
import { Button, IconButton } from '../../design/button';
import { CardBottom, CardCell, CardTop } from '../../design/card-list';
import { PageHeader, QueryState, RegisterRow } from '../../design/register';
import { Screen } from '../../design/screen';
import { Notice, ScreenState } from '../../design/screen-state';
import { TextField } from '../../design/text-field';
import { useToast } from '../../design/toast';
import { colors, space } from '../../design/tokens';
import { useWorkspace } from '../auth/workspace-context';
import { webAppUrl } from '../more/web-areas';
import { priceListBadge, priceListCountsLabel, type PriceListSummary } from './price-lists-register';
import { usePriceLists } from './price-lists.api';

function listSubtitle(item: PriceListSummary): string {
  const counts = priceListCountsLabel(item.productCount, item.customerCount);

  return item.description?.trim() ? `${counts} · ${item.description.trim()}` : counts;
}

export function PriceListsScreen() {
  const router = useRouter();
  const toast = useToast();
  const { online } = useWorkspace();
  const [search, setSearch] = useState('');
  const deferred = useDeferredValue(search);
  const query = usePriceLists(deferred);
  const data = savedData(query.data, query.error);
  const items = data?.pages.flatMap((page) => page.priceLists) ?? [];
  const denied = isAccessFailure(query.error);

  const openWebEditor = async () => {
    if (!online) {
      toast('Connect to the internet to edit price lists on the web.');

      return;
    }

    const extra = Constants.expoConfig?.extra;

    try {
      await Linking.openURL(webAppUrl('/inventory/price-lists', extra?.webUrl, extra?.apiUrl));
    } catch (error) {
      logFailure('Open price lists on web', error);
      toast('Couldn’t open the web app.');
    }
  };

  return (
    <Screen>
      <View style={styles.header}>
        <PageHeader title="Price Lists" back>
          <Button size="sm" tone="secondary" icon="open-outline" label="Edit on web" onPress={() => void openWebEditor()} />
        </PageHeader>
        <TextField
          label="Search price lists"
          hideLabel
          icon="search"
          value={search}
          onChangeText={setSearch}
          placeholder="Search price list name"
          autoCorrect={false}
          trailing={search ? <IconButton icon="close-circle" label="Clear search" onPress={() => setSearch('')} /> : null}
        />
        <Notice message="View rates and assigned customers here. Create or edit price lists in the web app." />
      </View>
      <FlatList
        data={denied ? [] : items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={online ? <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={colors.accent} /> : undefined}
        ListHeaderComponent={items.length ? <CardTop /> : undefined}
        renderItem={({ item, index }) => (
          <CardCell divider={index > 0}>
            <RegisterRow
              title={item.name}
              detail={listSubtitle(item)}
              badge={priceListBadge(item)}
              onPress={() => router.push({ pathname: '/price-list-detail', params: { priceListId: item.id, name: item.name } })}
            />
          </CardCell>
        )}
        ListEmptyComponent={!query.error && !query.isPending && online ? (
          <ScreenState
            icon="pricetags-outline"
            title={deferred.trim() ? 'No matching price lists' : 'No price lists yet'}
            detail={deferred.trim() ? 'Try another name.' : 'Create your first price list in the web app.'}
          />
        ) : undefined}
        ListFooterComponent={
          <View style={styles.footer}>
            {items.length ? <CardBottom /> : null}
            <QueryState
              busy={query.isPending}
              error={query.error}
              offline={!online}
              cached={Boolean(data)}
              retry={() => void query.refetch()}
            />
            {online && query.hasNextPage && !denied ? (
              <Button label="Load more" tone="secondary" busy={query.isFetchingNextPage} onPress={() => void query.fetchNextPage()} />
            ) : null}
          </View>
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.md },
  list: { paddingHorizontal: space.lg, paddingBottom: space.xl },
  footer: { gap: space.md },
});
