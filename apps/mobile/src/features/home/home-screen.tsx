import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { savedData } from '../../core/saved-data';
import { requestJson } from '../../core/http-client';
import { queryKeys } from '../../core/query-keys';
import { BrandMark } from '../../design/brand';
import { Button } from '../../design/button';
import { CardBottom, CardCell, CardTop } from '../../design/card-list';
import { QueryState, SectionTitle } from '../../design/register';
import { Screen } from '../../design/screen';
import { ScreenState } from '../../design/screen-state';
import { Segments } from '../../design/segments';
import { SyncPill as PosSyncPill } from '../../design/sync-pill';
import { SyncPill as StatusSyncPill } from '../../design/sync-status';
import { colors, font, space } from '../../design/tokens';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import { usePos } from '../pos/pos-provider';
import { summarizeToday } from '../pos/pos-sales-summary';
import { SalesDocumentRow } from '../sales/sales-row';
import { useSalesRegister } from '../sales/sales.api';
import { dashboardSchema, mergePosSales, posWindow } from './home-data';
import { HomeSummary } from './home-summary';
import { SaleRow } from './sale-row';

function PosHome() {
  const pos = usePos();
  const client = useQueryClient();
  const { scope } = useWorkspace();
  const syncedAt = pos.sales.reduce((latest, sale) => sale.status === 'synced' ? Math.max(latest, sale.syncedAt) : latest, 0);
  const previous = useRef(syncedAt);

  useEffect(() => {
    if (!pos.sync.running && previous.current !== syncedAt) {
      previous.current = syncedAt;
      void client.invalidateQueries({ queryKey: queryKeys.sales(scope) });
    }
  }, [client, scope, syncedAt, pos.sync.running]);

  return <HomeContent pos={pos} />;
}

export function HomeScreen() {
  const { session } = useWorkspace();

  return accessFor(session).pos ? <PosHome /> : <HomeContent />;
}

function HomeContent({ pos }: { pos?: ReturnType<typeof usePos> }) {
  const { organization, session, scope, online } = useWorkspace();
  const [period, setPeriod] = useState('7 days');
  const range = posWindow(new Date(), period === '7 days');
  const dashboard = useQuery({
    queryKey: queryKeys.salesRegister(scope, 'dashboard', range.dateTo),
    queryFn: () => requestJson('/api/dashboard/overview?role=sales&period=week', dashboardSchema),
    enabled: online,
  });
  const history = useSalesRegister({ kind: 'invoices', pos: range });
  const canView = accessFor(session).invoices;
  const server = canView ? savedData(history.data, history.error)?.pages.flatMap((page) => page.items) : undefined;
  const remote = canView && (online || Boolean(server));
  const summary = savedData(dashboard.data, dashboard.error);
  const rows = mergePosSales(pos?.sales ?? [], server, range);
  const posSummary = pos ? summarizeToday(pos.sales, Date.now()) : null;
  const refreshing = dashboard.isRefetching || history.isRefetching;
  const showHistory = Boolean(pos || remote);

  const refresh = () => {
    void dashboard.refetch();

    if (remote) {
      void history.refetch();
    }

    if (pos) {
      void pos.syncNow();
    }
  };
  const loadMore = () => void history.fetchNextPage();

  return (
    <Screen>
      <FlatList
        contentContainerStyle={styles.body}
        data={rows}
        keyExtractor={(item) => item.id}
        refreshControl={online ? <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} /> : undefined}
        ListHeaderComponent={
          <View style={styles.head}>
            <View style={styles.header}>
              <BrandMark size={36} />
              <View style={styles.org}>
                <Text accessibilityRole="header" numberOfLines={1} style={font.heading}>{organization.name}</Text>
                <Text numberOfLines={1} style={styles.role}>{session.user.name} · {session.actorRole}</Text>
              </View>
              {pos && posSummary ? (
                <PosSyncPill
                  online={pos.sync.online}
                  running={pos.sync.running || refreshing}
                  waiting={posSummary.waiting}
                  needsAttention={Boolean(posSummary.rejected || pos.storageWarning || pos.sync.lastError)}
                  onPress={refresh}
                />
              ) : (
                <StatusSyncPill />
              )}
            </View>
            <HomeSummary data={summary} pos={pos} />
            {online || !pos ? (
              <QueryState busy={dashboard.isPending && !pos} offline={!online} cached={Boolean(summary)} error={dashboard.error} retry={() => void dashboard.refetch()} />
            ) : null}
            {showHistory ? (
              <CardTop>
                <SectionTitle title="POS sales">
                  <View style={styles.period}>
                    <Segments options={['Today', '7 days']} value={period} onChange={setPeriod} />
                  </View>
                </SectionTitle>
              </CardTop>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <CardCell divider>
            {'docType' in item ? <SalesDocumentRow item={item} /> : null}
            {!('docType' in item) && pos ? <SaleRow sale={item} online={online} onDismiss={pos.dismissSale} /> : null}
          </CardCell>
        )}
        ListEmptyComponent={showHistory && (!remote || server) && !history.hasNextPage && !pos?.storageWarning ? (
          <CardCell divider><ScreenState icon="receipt-outline" title="No POS sales" detail="No sales for this period." /></CardCell>
        ) : undefined}
        ListFooterComponent={
          <View>
            {showHistory ? <CardBottom /> : null}
            {remote ? (
              <View style={styles.footer}>
                <QueryState
                  busy={history.isPending && rows.length === 0}
                  cached={Boolean(server)}
                  error={history.error}
                  retry={history.isFetchNextPageError ? loadMore : () => void history.refetch()}
                />
                {online && history.hasNextPage && !history.error ? (
                  <Button label="Load more" tone="secondary" busy={history.isFetchingNextPage} onPress={loadMore} />
                ) : null}
              </View>
            ) : null}
          </View>
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: space.lg, paddingBottom: space.lg },
  head: { gap: space.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingTop: space.sm },
  org: { flex: 1, minWidth: 0 },
  role: { ...font.small, textTransform: 'capitalize' },
  period: { width: 150 },
  footer: { paddingVertical: space.md, gap: space.md },
});
