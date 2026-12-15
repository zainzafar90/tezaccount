import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Button } from '../../design/button';
import { Card } from '../../design/card';
import { formatRupees } from '../../design/money';
import { Notice } from '../../design/screen-state';
import { SummaryCard, SummaryGrid } from '../../design/summary-card';
import { SyncPill } from '../../design/sync-pill';
import { space } from '../../design/tokens';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import type { usePos } from '../pos/pos-provider';
import { summarizeToday } from '../pos/pos-sales-summary';
import type { Dashboard } from './home-data';

interface SummaryProps {
  data?: Dashboard;
  pos?: ReturnType<typeof usePos>;
}

function plural(count: number, word: string) {
  return `${count} ${count === 1 ? word : `${word}s`}`;
}

/* Same cards as web dashboard summary */
export function HomeSummary({ data, pos }: SummaryProps) {
  const router = useRouter();
  const { session } = useWorkspace();
  const access = accessFor(session);
  const { waiting, rejected, totalMinor, count } = summarizeToday(pos?.sales ?? [], Date.now());
  const posted = data?.sales != null;
  const salesCount = posted ? data.count : count;

  return (
    <>
      {pos ? (
        <View style={styles.actions}>
          <Button label="Sale" icon="add" onPress={() => router.navigate('/sale')} style={styles.newSale} />
          <Button label="Scan" icon="barcode-outline" tone="secondary" onPress={() => router.push('/scan')} style={styles.scan} />
        </View>
      ) : null}
      {access.newInvoice && (!pos || !access.invoices) ? (
        <Button label="New invoice" icon="add" onPress={() => router.push('/new-invoice')} />
      ) : null}
      <SummaryGrid>
        {posted || pos ? (
          <SummaryCard
            label={posted ? 'Today’s sales' : 'Today on this phone'}
            amount={formatRupees(data?.sales ?? totalMinor)}
            detail={salesCount == null ? undefined : plural(salesCount, 'sale')}
            onPress={access.invoices ? () => router.navigate('/invoices') : undefined}
          />
        ) : null}
        {data?.receivables != null ? (
          <SummaryCard
            label="To receive"
            amount={formatRupees(data.receivables)}
            tone={data.receivables < 0n ? 'payable' : 'positive'}
            detail={data.overdue ? `${plural(data.overdue, 'customer')} overdue` : undefined}
            onPress={access.customers ? () => router.navigate('/customers') : undefined}
          />
        ) : null}
        {access.bills && data?.payables != null ? (
          <SummaryCard
            label="To pay"
            amount={formatRupees(data.payables)}
            tone="payable"
            detail="Open supplier bills"
            onPress={() => router.push({ pathname: '/purchases', params: { tab: 'bills' } })}
          />
        ) : null}
      </SummaryGrid>
      {pos ? (
        <Card>
          <SyncPill
            online={pos.sync.online}
            running={pos.sync.running}
            waiting={waiting}
            needsAttention={Boolean(rejected || pos.storageWarning || pos.sync.lastError)}
            onPress={() => void pos.syncNow()}
          />
        </Card>
      ) : null}
      {pos?.storageWarning ? <Notice message={pos.storageWarning} /> : null}
      {pos?.sync.lastError ? <Notice message={pos.sync.lastError} /> : null}
      {rejected > 0 ? <Notice message={`Sales to review (${rejected}) are excluded from the total.`} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: space.sm },
  newSale: { flex: 3 },
  scan: { flex: 2 },
});
