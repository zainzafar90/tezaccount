import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Button } from '../../design/button';
import { formatRupees } from '../../design/money';
import { RegisterRow } from '../../design/register';
import { Notice } from '../../design/screen-state';
import { SummaryCard } from '../../design/summary-card';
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

export function HomeSummary({ data, pos }: SummaryProps) {
  const router = useRouter();
  const { session } = useWorkspace();
  const access = accessFor(session);
  const { waiting, rejected, totalMinor, count } = summarizeToday(pos?.sales ?? [], Date.now());
  const posted = data?.sales != null;
  const salesCount = posted ? data.count : count;
  const salesLabel = salesCount == null ? undefined : `${salesCount} ${salesCount === 1 ? 'sale' : 'sales'}`;
  const overdue = data?.overdue == null ? undefined : `${data.overdue} overdue ${data.overdue === 1 ? 'customer' : 'customers'}`;
  const hasBalances = data?.receivables != null || overdue || (access.bills && data?.payables != null);

  const viewCustomers = () => router.navigate('/customers');
  const viewBills = () => router.push({ pathname: '/purchases', params: { tab: 'bills' } });

  return (
    <>
      {posted || pos ? (
        <SummaryCard
          label={posted ? 'Today’s posted sales' : 'Today on this phone'}
          amount={formatRupees(data?.sales ?? totalMinor)}
          detail={salesLabel}
        >
          {pos ? (
            <SyncPill
              online={pos.sync.online}
              running={pos.sync.running}
              waiting={waiting}
              needsAttention={Boolean(rejected || pos.storageWarning || pos.sync.lastError)}
              onPress={() => void pos.syncNow()}
            />
          ) : null}
        </SummaryCard>
      ) : null}
      {pos?.storageWarning ? <Notice message={pos.storageWarning} /> : null}
      {pos?.sync.lastError ? <Notice message={pos.sync.lastError} /> : null}
      {rejected > 0 ? <Notice message={`Sales to review (${rejected}) are excluded from the total.`} /> : null}
      {pos ? (
        <View style={styles.actions}>
          <Button label="New sale" icon="add" onPress={() => router.navigate('/sale')} style={styles.newSale} />
          <Button label="Scan" icon="barcode-outline" tone="secondary" onPress={() => router.push('/scan')} style={styles.scan} />
        </View>
      ) : null}
      {access.newInvoice && (!pos || !access.invoices) ? (
        <Button label="New invoice" icon="add" onPress={() => router.push('/new-invoice')} />
      ) : null}
      {data && hasBalances ? (
        <View>
          {data.receivables != null || overdue ? (
            <RegisterRow
              title="Customers owe you"
              detail={overdue}
              amount={data.receivables == null ? undefined : formatRupees(data.receivables)}
              onPress={access.customers ? viewCustomers : undefined}
            />
          ) : null}
          {access.bills && data.payables != null ? (
            <RegisterRow title="Open supplier bills" amount={formatRupees(data.payables)} tone="danger" onPress={viewBills} />
          ) : null}
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: space.md },
  newSale: { flex: 3 },
  scan: { flex: 2 },
});
