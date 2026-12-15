import { useLocalSearchParams, useRouter } from 'expo-router';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import { Button } from '../../design/button';
import { Card } from '../../design/card';
import { friendlyDate } from '../../design/friendly-date';
import { formatRupees, readMinor } from '../../design/money';
import { savedData } from '../../core/saved-data';
import { PageHeader, QueryState, RegisterRow, SectionTitle } from '../../design/register';
import { Screen } from '../../design/screen';
import { ScreenState } from '../../design/screen-state';
import { StatusBadge } from '../../design/status-badge';
import { colors, font, space, typeface } from '../../design/tokens';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import { SharePdf } from '../sharing/share-pdf';
import { invoiceStatus, type InvoiceDetail } from './sales-register';
import { useInvoiceDetail } from './sales.api';

function Headline({ invoice }: Pick<InvoiceDetail, 'invoice'>) {
  const { due, open, label, tone, total } = invoiceStatus(invoice);
  const dates = [friendlyDate(invoice.invoiceDate)];

  if (open && invoice.dueDate) {
    dates.push(`Due ${friendlyDate(invoice.dueDate)}`);
  }

  return (
    <View style={styles.headline} accessible>
      <View style={styles.meta}>
        <StatusBadge label={open ? 'Open' : label} tone={tone} />
        <Text style={font.small}>{dates.join(' · ')}</Text>
      </View>
      <Text style={styles.caption}>{open ? 'Balance due' : 'Invoice total'}</Text>
      <Text style={[styles.amount, open && styles.open]}>{formatRupees(open ? due : total)}</Text>
      {open ? <Text style={font.small}>of {formatRupees(total)}</Text> : null}
    </View>
  );
}

function InvoiceBody({ invoice, customer, lines }: InvoiceDetail) {
  const router = useRouter();
  const { session } = useWorkspace();
  const access = accessFor(session);
  const { due, open, total } = invoiceStatus(invoice);
  const money = (major: number, minor?: string | null) => readMinor(major, minor);
  const paid = money(invoice.paid, invoice.paidMinor);
  const credited = money(invoice.credited, invoice.creditedMinor);
  const discount = money(invoice.discount, invoice.discountMinor);
  const tax = money(invoice.tax, invoice.taxMinor);

  const viewCustomer = () => router.push({ pathname: '/customer-detail', params: { customerId: customer.id } });
  const receive = () => router.push({ pathname: '/receive-payment', params: { customerId: customer.id, invoiceId: invoice.id } });

  return (
    <>
      <Card>
        <Headline invoice={invoice} />
        <RegisterRow
          title={customer.name}
          detail={customer.phone}
          onPress={access.customers && access.khata && customer.id ? viewCustomer : undefined}
        />
      </Card>
      <View style={styles.actions}>
        {access.receive && open && customer.id ? (
          <Button label="Receive Payment" icon="arrow-down" onPress={receive} style={styles.grow} />
        ) : null}
        <View style={styles.grow}><SharePdf kind="invoice" id={invoice.id} label="Share PDF" size="md" /></View>
      </View>
      <Card>
        <SectionTitle title="Items" detail={`${lines.length} ${lines.length === 1 ? 'line' : 'lines'}`} />
        {lines.map((line) => (
          <RegisterRow
            key={line.id}
            title={line.productName}
            detail={`${line.qty} × ${formatRupees(money(line.unitPrice, line.unitPriceMinor))}`}
            amount={formatRupees(money(line.lineTotal, line.lineTotalMinor))}
          />
        ))}
        {lines.length === 0 ? <ScreenState title="No product lines" /> : null}
      </Card>
      <Card>
        {discount || tax ? <RegisterRow title="Subtotal" amount={formatRupees(money(invoice.subtotal, invoice.subtotalMinor))} /> : null}
        {discount ? <RegisterRow title="Discount" amount={`− ${formatRupees(discount)}`} /> : null}
        {tax ? <RegisterRow title="Tax" amount={formatRupees(tax)} /> : null}
        <RegisterRow title="Total" amount={formatRupees(total)} strong />
        {paid ? <RegisterRow title="Paid" amount={formatRupees(paid)} /> : null}
        {credited ? <RegisterRow title="Credited" amount={formatRupees(credited)} /> : null}
        {open ? <RegisterRow title="Balance due" amount={formatRupees(due)} tone="positive" strong /> : null}
      </Card>
    </>
  );
}

export function InvoiceDetailScreen() {
  const { online } = useWorkspace();
  const { invoiceId } = useLocalSearchParams<{ invoiceId?: string }>();
  const validId = z.string().uuid().safeParse(invoiceId).data;
  const query = useInvoiceDetail(validId ?? '');
  const detail = savedData(query.data, query.error);

  const refresh = () => void query.refetch();

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.header}><PageHeader title={detail?.invoice.invoiceNumber ?? 'Sales Invoice'} back /></View>
      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={online && validId ? <RefreshControl refreshing={query.isRefetching} onRefresh={refresh} tintColor={colors.accent} /> : undefined}
      >
        {!validId ? <ScreenState title="Invoice unavailable" detail="Choose a Sales Invoice from the list." /> : null}
        {validId ? <QueryState offline={!online} cached={Boolean(detail)} busy={query.isPending} error={query.error} retry={refresh} /> : null}
        {detail ? <InvoiceBody {...detail} /> : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: space.lg },
  body: { paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.md },
  headline: { padding: space.lg, gap: 2 },
  meta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.sm },
  caption: { ...typeface.regular, fontSize: 13, color: colors.subtle },
  amount: { ...font.total },
  open: { color: colors.accentText },
  actions: { flexDirection: 'row', gap: space.sm },
  grow: { flex: 1 },
});
