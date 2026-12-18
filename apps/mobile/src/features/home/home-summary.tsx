import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Button } from '../../design/button';
import { formatRupees } from '../../design/money';
import { Notice } from '../../design/screen-state';
import { SummaryCard, SummaryGrid } from '../../design/summary-card';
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

/* Hero sales above split receivables/payables */
export function HomeSummary({ data, pos }: SummaryProps) {
  const router = useRouter();
  const { session } = useWorkspace();
  const access = accessFor(session);
  const { totalMinor, count } = summarizeToday(pos?.sales ?? [], Date.now());
  const posted = data?.sales != null;
  const salesCount = posted ? data.count : count;
  const receivables = data?.receivables ?? null;
  const payables = access.bills ? (data?.payables ?? null) : null;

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
      {posted || pos ? (
        <SummaryCard
          large
          label={posted ? 'Today’s sales' : 'Today on this phone'}
          amount={formatRupees(data?.sales ?? totalMinor)}
          detail={salesCount == null ? undefined : plural(salesCount, 'sale')}
          onPress={access.invoices ? () => router.navigate('/invoices') : undefined}
        />
      ) : null}
      {receivables != null || payables != null ? (
        <SummaryGrid>
          {receivables != null ? (
            <SummaryCard
              large={payables == null}
              label="To receive"
              amount={formatRupees(receivables)}
              tone={receivables < 0n ? 'payable' : 'positive'}
              detail={data?.overdue ? `${plural(data.overdue, 'customer')} overdue` : undefined}
              onPress={access.customers ? () => router.navigate('/customers') : undefined}
            />
          ) : null}
          {payables != null ? (
            <SummaryCard
              large={receivables == null}
              label="To pay"
              amount={formatRupees(payables)}
              tone="payable"
              detail="Open supplier bills"
              onPress={() => router.push({ pathname: '/purchases', params: { tab: 'bills' } })}
            />
          ) : null}
        </SummaryGrid>
      ) : null}
      {pos?.storageWarning ? <Notice message={pos.storageWarning} /> : null}
      {pos?.sync.lastError ? <Notice message={pos.sync.lastError} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: space.sm },
  newSale: { flex: 3 },
  scan: { flex: 2 },
});
