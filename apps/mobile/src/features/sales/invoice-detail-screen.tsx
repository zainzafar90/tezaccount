import { useLocalSearchParams, useRouter } from 'expo-router';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import { Button } from '../../design/button';
import { formatRupees, readMinor } from '../../design/money';
import { PageHeader, QueryState, RegisterRow } from '../../design/register';
import { Screen } from '../../design/screen';
import { ScreenState } from '../../design/screen-state';
import { SummaryCard } from '../../design/summary-card';
import { colors, font, space } from '../../design/tokens';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import { SharePdf } from '../sharing/share-pdf';
import { invoiceStatus, type InvoiceDetail } from './sales-register';
import { useInvoiceDetail } from './sales.api';

function InvoiceBody({ invoice, customer, lines }: InvoiceDetail) {
  const router = useRouter();
  const { session } = useWorkspace();
  const access = accessFor(session);
  const { due, open, label, total } = invoiceStatus(invoice);
  const paid = readMinor(invoice.paid, invoice.paidMinor);
  const credited = readMinor(invoice.credited, invoice.creditedMinor);
  const discount = readMinor(invoice.discount, invoice.discountMinor);
  const tax = readMinor(invoice.tax, invoice.taxMinor);
  const dates = [invoice.invoiceDate];

  if (open && invoice.dueDate) {
    dates.push(`Due ${invoice.dueDate}`);
  }

  const viewCustomer = () => router.push({ pathname: '/customer-detail', params: { customerId: customer.id } });
  const receive = () => router.push({
    pathname: '/receive-payment',
    params: { customerId: customer.id, invoiceId: invoice.id },
  });

  return (
    <>
      <SummaryCard
        label={open ? 'Open balance' : `${label} · Invoice total`}
        amount={formatRupees(open ? due : total)}
        detail={dates.join(' · ')}
        credit={invoice.status === 'voided'}
      />
      <RegisterRow
        title={customer.name}
        detail={customer.phone}
        onPress={access.customers && access.khata && customer.id ? viewCustomer : undefined}
      />
      {access.receive && open && customer.id ? (
        <Button label="Receive payment" icon="cash-outline" onPress={receive} />
      ) : null}
      <SharePdf kind="invoice" id={invoice.id} label="Share invoice PDF" />
      <View>
        <Text accessibilityRole="header" style={font.heading}>Products</Text>
        {lines.map((line) => (
          <RegisterRow
            key={line.id}
            title={line.productName}
            detail={`${line.qty} × ${formatRupees(readMinor(line.unitPrice, line.unitPriceMinor))}`}
            amount={formatRupees(readMinor(line.lineTotal, line.lineTotalMinor))}
          />
        ))}
        {lines.length === 0 ? <ScreenState title="No product lines" /> : null}
      </View>
      <View>
        {discount || tax ? <RegisterRow title="Subtotal" amount={formatRupees(readMinor(invoice.subtotal, invoice.subtotalMinor))} /> : null}
        {discount ? <RegisterRow title="Discount" amount={formatRupees(discount)} /> : null}
        {tax ? <RegisterRow title="Tax" amount={formatRupees(tax)} /> : null}
        <RegisterRow title="Invoice total" amount={formatRupees(total)} />
        {paid ? <RegisterRow title="Paid" amount={formatRupees(paid)} /> : null}
        {credited ? <RegisterRow title="Credited" amount={formatRupees(credited)} /> : null}
      </View>
    </>
  );
}

export function InvoiceDetailScreen() {
  const { online } = useWorkspace();
  const { invoiceId } = useLocalSearchParams<{ invoiceId?: string }>();
  const validId = z.string().uuid().safeParse(invoiceId).data;
  const query = useInvoiceDetail(validId ?? '');
  const detail = online && !query.error ? query.data : undefined;

  const refresh = () => void query.refetch();

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.header}><PageHeader title={detail?.invoice.invoiceNumber ?? 'Sales Invoice'} back /></View>
      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={online && validId ? (
          <RefreshControl refreshing={query.isRefetching} onRefresh={refresh} tintColor={colors.accent} />
        ) : undefined}
      >
        {!validId ? <ScreenState title="Invoice unavailable" detail="Choose a Sales Invoice from the list." /> : null}
        {validId ? <QueryState offline={!online} busy={query.isPending} error={query.error} retry={refresh} /> : null}
        {detail ? <InvoiceBody {...detail} /> : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { padding: space.lg },
  body: { paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.md },
});
