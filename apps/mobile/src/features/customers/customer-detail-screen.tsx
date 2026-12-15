import { useLocalSearchParams, useRouter } from 'expo-router';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import { Button } from '../../design/button';
import { Card } from '../../design/card';
import { formatRupees, readMinor } from '../../design/money';
import { savedData } from '../../core/saved-data';
import { PageHeader, QueryState } from '../../design/register';
import { Screen } from '../../design/screen';
import { ScreenState } from '../../design/screen-state';
import { colors, font, space, typeface } from '../../design/tokens';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import { ShareKhataLink, SharePdf } from '../sharing/share-pdf';
import { CustomerActivity } from './customer-activity';
import type { CustomerDetail } from './customer-register';
import { useCustomer } from './customer.api';

function balanceText(balance: bigint) {
  if (balance === 0n) {
    return { label: 'Open Ledger Balance', amount: formatRupees(0n), style: styles.settled };
  }

  return balance < 0n
    ? { label: 'Customer advance', amount: formatRupees(-balance), style: styles.credit }
    : { label: 'Open Ledger Balance', amount: formatRupees(balance), style: styles.due };
}

/* Mirrors web Khata PartyHeader */
function PartyHeader({ customer }: { customer: CustomerDetail }) {
  const balance = balanceText(readMinor(customer.openReceivable, customer.openReceivableMinor));
  const billed = formatRupees(readMinor(customer.totalBilled, customer.totalBilledMinor));
  const paid = formatRupees(readMinor(customer.totalCollected, customer.totalCollectedMinor));

  return (
    <Card>
      <View style={styles.party} accessible>
        <Text accessibilityRole="header" style={font.title}>{customer.businessName}</Text>
        <Text style={styles.subtle}>{[customer.phone, `Billed ${billed}`, `Paid ${paid}`].filter(Boolean).join(' · ')}</Text>
        <Text style={[styles.subtle, styles.gap]}>{balance.label}</Text>
        <Text style={[styles.balance, balance.style]}>{balance.amount}</Text>
      </View>
      <View style={styles.actions}>
        <SharePdf kind="statement" id={customer.id} label="Monthly Ledger" />
        <ShareKhataLink token={customer.liveKhataToken} />
      </View>
    </Card>
  );
}

/* Web keeps these pinned above the nav */
function PartyActions({ customerId }: { customerId: string }) {
  const router = useRouter();
  const { session } = useWorkspace();
  const access = accessFor(session);
  const params = { customerId };

  if (!access.receive && !access.newInvoice) {
    return null;
  }

  return (
    <View style={styles.bar}>
      {access.receive ? (
        <Button icon="arrow-down" label="Receive Payment" style={styles.grow}
          onPress={() => router.push({ pathname: '/receive-payment', params })} />
      ) : null}
      {access.newInvoice ? (
        <Button tone="dark" icon="add" label="New Invoice" style={styles.grow}
          onPress={() => router.push({ pathname: '/new-invoice', params })} />
      ) : null}
    </View>
  );
}

export function CustomerDetailScreen() {
  const router = useRouter();
  const { session, online } = useWorkspace();
  const params = useLocalSearchParams<{ customerId?: string }>();
  const customerId = z.string().uuid().safeParse(params.customerId).data;
  const query = useCustomer(customerId ?? '');
  const customer = savedData(query.data, query.error);

  const refresh = () => void query.refetch();
  const edit = () => router.push({ pathname: '/edit-customer', params: { customerId } });

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.header}>
        <PageHeader title="Khata" back>
          {customer && accessFor(session).editCustomer ? <Button size="sm" tone="secondary" icon="create-outline" label="Edit" onPress={edit} /> : null}
        </PageHeader>
      </View>
      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={online && customerId ? <RefreshControl refreshing={query.isRefetching} onRefresh={refresh} tintColor={colors.accent} /> : undefined}
      >
        {customerId ? (
          <QueryState busy={query.isPending} offline={!online} cached={Boolean(customer)} error={query.error} retry={refresh} />
        ) : <ScreenState title="Customer not found" detail="Choose a customer from the list." />}
        {customer ? <PartyHeader customer={customer} /> : null}
        {customer ? <CustomerActivity customer={customer} /> : null}
      </ScrollView>
      {customer ? <PartyActions customerId={customer.id} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: space.lg },
  body: { paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.md },
  party: { padding: space.lg, gap: 2 },
  subtle: { ...typeface.regular, fontSize: 13, lineHeight: 18, color: colors.subtle },
  gap: { marginTop: space.md },
  balance: { fontSize: 22, lineHeight: 28, ...typeface.medium, fontVariant: ['tabular-nums'] },
  due: { color: colors.accentText },
  credit: { color: colors.credit },
  settled: { color: colors.muted },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.md },
  bar: {
    flexDirection: 'row',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: colors.bg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  grow: { flex: 1 },
});
