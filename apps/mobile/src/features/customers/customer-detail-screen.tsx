import { useLocalSearchParams, useRouter } from 'expo-router';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import { Button } from '../../design/button';
import { formatRupees, readMinor } from '../../design/money';
import { paymentModeLabel } from '../../design/document-labels';
import { PageHeader, QueryState, RegisterRow } from '../../design/register';
import { Screen } from '../../design/screen';
import { ScreenState } from '../../design/screen-state';
import { SummaryCard } from '../../design/summary-card';
import { colors, font, space } from '../../design/tokens';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import { ShareKhataLink, SharePdf } from '../sharing/share-pdf';
import type { CustomerDetail } from './customer-register';
import { useCustomer } from './customer.api';

const RECENT = 5;

function CustomerActivity({ customer }: { customer: CustomerDetail }) {
  const router = useRouter();
  const { session } = useWorkspace();
  const access = accessFor(session);
  const invoices = customer.invoices.slice(-RECENT).reverse();
  const receipts = customer.receipts.slice(0, RECENT);

  const showAll = (tab: 'invoices' | 'receipts') => {
    router.push({ pathname: '/invoices', params: { tab, customerId: customer.id } });
  };

  return (
    <>
      {access.invoices ? (
        <View>
          <Text accessibilityRole="header" style={font.heading}>Sales invoices</Text>
          {invoices.map((invoice) => {
            const due = readMinor(invoice.balanceDue, invoice.balanceDueMinor);

            return (
              <RegisterRow
                key={invoice.id}
                title={invoice.invoiceNumber}
                detail={invoice.invoiceDate}
                amount={formatRupees(readMinor(invoice.total, invoice.totalMinor))}
                caption={due > 0n ? `${formatRupees(due)} due` : 'Paid'}
                onPress={() => router.push({ pathname: '/invoice-detail', params: { invoiceId: invoice.id } })}
              />
            );
          })}
          {!invoices.length ? <Text style={styles.empty}>No sales invoices yet</Text> : null}
          {customer.invoices.length > RECENT ? (
            <Button label="View all invoices" tone="quiet" onPress={() => showAll('invoices')} />
          ) : null}
        </View>
      ) : null}
      {access.receipts ? (
        <View>
          <Text accessibilityRole="header" style={font.heading}>Receipts</Text>
          {receipts.map((receipt) => (
            <View key={receipt.id} style={styles.row}>
              <View style={styles.item}>
                <RegisterRow
                  title={receipt.voucherNo}
                  detail={receipt.paymentDate}
                  amount={formatRupees(readMinor(receipt.totalSettled, receipt.totalSettledMinor))}
                  caption={paymentModeLabel(receipt.paymentMode)}
                />
              </View>
              <SharePdf kind="receipt" id={receipt.id} label={`Share Receipt ${receipt.voucherNo}`} compact />
            </View>
          ))}
          {!receipts.length ? <Text style={styles.empty}>No receipts yet</Text> : null}
          {customer.receipts.length > RECENT ? (
            <Button label="View all receipts" tone="quiet" onPress={() => showAll('receipts')} />
          ) : null}
        </View>
      ) : null}
    </>
  );
}

function CustomerBody({ customer }: { customer: CustomerDetail }) {
  const router = useRouter();
  const { session } = useWorkspace();
  const access = accessFor(session);
  const balance = readMinor(customer.openReceivable, customer.openReceivableMinor);
  const credit = balance < 0n;
  const params = { customerId: customer.id };

  return (
    <>
      <View style={styles.info}>
        <Text accessibilityRole="header" style={font.title}>{customer.businessName}</Text>
        {customer.phone ? <Text style={font.small}>{customer.phone}</Text> : null}
      </View>
      <SummaryCard
        label={credit ? 'Customer credit' : 'Open balance'}
        amount={formatRupees(credit ? -balance : balance)}
        credit={credit}
      />
      {access.receive ? (
        <Button label="Receive payment" icon="cash-outline" onPress={() => router.push({ pathname: '/receive-payment', params })} />
      ) : null}
      {access.newInvoice ? (
        <Button label="New invoice" tone="secondary" icon="add" onPress={() => router.push({ pathname: '/new-invoice', params })} />
      ) : null}
      <View>
        <RegisterRow title="Total billed" amount={formatRupees(readMinor(customer.totalBilled, customer.totalBilledMinor))} />
        <RegisterRow title="Total collected" amount={formatRupees(readMinor(customer.totalCollected, customer.totalCollectedMinor))} />
      </View>
      <View>
        <SharePdf kind="statement" id={customer.id} />
        <ShareKhataLink token={customer.liveKhataToken} />
      </View>
      <CustomerActivity customer={customer} />
    </>
  );
}

export function CustomerDetailScreen() {
  const router = useRouter();
  const { session, online } = useWorkspace();
  const params = useLocalSearchParams<{ customerId?: string }>();
  const customerId = z.string().uuid().safeParse(params.customerId).data;
  const query = useCustomer(customerId ?? '');
  const customer = online && !query.error ? query.data : undefined;

  const refresh = () => void query.refetch();

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.header}>
        <PageHeader title="Khata" back>
          {customer && accessFor(session).editCustomer ? (
            <Button label="Edit" tone="quiet" icon="create-outline"
              onPress={() => router.push({ pathname: '/edit-customer', params: { customerId: customer.id } })} />
          ) : null}
        </PageHeader>
      </View>
      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={online && customerId ? (
          <RefreshControl refreshing={query.isRefetching} onRefresh={refresh} tintColor={colors.accent} />
        ) : undefined}
      >
        {customerId ? (
          <QueryState busy={query.isPending} offline={!online} error={query.error} retry={refresh} />
        ) : <ScreenState title="Customer not found" detail="Choose a customer from the list." />}
        {customer ? <CustomerBody customer={customer} /> : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { padding: space.lg },
  body: { paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.lg },
  info: { gap: space.xs },
  item: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  empty: { ...font.small, paddingVertical: space.md },
});
