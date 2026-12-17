import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import { savedData } from '../../core/saved-data';
import { Button } from '../../design/button';
import { Card } from '../../design/card';
import { DetailsCard, ExpandRow, type FactItem } from '../../design/expand-row';
import { friendlyDate } from '../../design/friendly-date';
import { CollapsibleJournal } from '../../design/journal-card';
import { formatMajorMoney, formatMoney, readMinor } from '../../design/money';
import { PageHeader, QueryState, RegisterRow, SectionTitle } from '../../design/register';
import { Screen } from '../../design/screen';
import { ScreenState } from '../../design/screen-state';
import { StatusBadge } from '../../design/status-badge';
import { colors, font, space, typeface } from '../../design/tokens';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import { SharePdf } from '../sharing/share-pdf';
import { invoiceDetails, invoiceLineFacts } from './invoice-detail-facts';
import { invoiceStatus, type InvoiceDetail } from './sales-register';
import { useInvoiceDetail } from './sales.api';

function Headline({ invoice, currency }: { invoice: InvoiceDetail['invoice']; currency: string }) {
  const { due, open, label, tone, total } = invoiceStatus(invoice, currency);
  const dates = [friendlyDate(invoice.invoiceDate)];

  if (open && invoice.dueDate) {
    dates.push(`Due ${friendlyDate(invoice.dueDate)}`);
  }

  let caption = 'Invoice total';

  if (open) {
    caption = 'Balance due';
  } else if (invoice.docType === 'SC') {
    caption = 'Credit note total';
  }

  return (
    <View style={styles.headline} accessible>
      <View style={styles.meta}>
        <StatusBadge label={open ? 'Open' : label} tone={tone} />
        <Text style={font.small}>{dates.join(' · ')}</Text>
      </View>
      <Text style={styles.caption}>{caption}</Text>
      <Text style={[styles.amount, open && styles.open, invoice.status === 'voided' && styles.voided]}>
        {formatMoney(open ? due : total, currency)}
      </Text>
    </View>
  );
}

function InvoiceBody({ org, hideCostAndMargin, invoice, customer, lines, slices, journalLines }: InvoiceDetail) {
  const router = useRouter();
  const { session } = useWorkspace();
  const [openLineId, setOpenLineId] = useState<string | null>(null);
  const [divisionsOpen, setDivisionsOpen] = useState(false);
  const access = accessFor(session);
  const currency = (org?.currency || 'PKR').toUpperCase();
  const { open, total } = invoiceStatus(invoice, currency);
  const money = (major: number, minor?: string | null) => readMinor(major, minor);
  const paid = money(invoice.paid, invoice.paidMinor);
  const credited = money(invoice.credited, invoice.creditedMinor);
  const discount = money(invoice.discount, invoice.discountMinor);
  const tax = money(invoice.tax, invoice.taxMinor);
  const units = [...new Set(lines.map((l) => l.unitName).filter((u): u is string => Boolean(u)))];
  const singleDivision = units.length === 1 ? units[0] : undefined;
  const divisionFacts: FactItem[] = (slices ?? []).map((s) => ({
    label: s.unitName,
    value: `${formatMajorMoney(s.remaining, currency)} left of ${formatMajorMoney(s.original, currency)}`,
  }));

  const viewCustomer = () => router.push({ pathname: '/customer-detail', params: { customerId: customer.id } });
  const receive = () => router.push({ pathname: '/receive-payment', params: { customerId: customer.id, invoiceId: invoice.id } });

  return (
    <>
      <Card>
        <Headline invoice={invoice} currency={currency} />
        <RegisterRow
          title={customer.name}
          detail={customer.phone}
          onPress={access.customers && access.khata && customer.id ? viewCustomer : undefined}
        />
      </Card>
      <View style={styles.actions}>
        {access.receive && open && invoice.docType === 'SI' && customer.id ? (
          <Button label="Get Payment" icon="arrow-down" onPress={receive} style={styles.grow} />
        ) : null}
        <View style={styles.grow}><SharePdf kind="invoice" id={invoice.id} label="Share PDF" size="md" /></View>
      </View>
      <Card>
        <SectionTitle title="Items" detail={`${lines.length} ${lines.length === 1 ? 'line' : 'lines'}`} />
        {lines.map((line) => (
          <ExpandRow
            key={line.id}
            title={line.productName}
            detail={`${line.qty} × ${formatMoney(money(line.unitPrice, line.unitPriceMinor), currency)}`}
            amount={formatMoney(money(line.lineTotal, line.lineTotalMinor), currency)}
            facts={invoiceLineFacts(line, currency, units.length > 1)}
            expanded={openLineId === line.id}
            onToggle={() => setOpenLineId((prev) => (prev === line.id ? null : line.id))}
          />
        ))}
        {lines.length === 0 ? <ScreenState title="No product lines" /> : null}
      </Card>
      <Card>
        {discount || tax ? <RegisterRow title="Subtotal" amount={formatMoney(money(invoice.subtotal, invoice.subtotalMinor), currency)} /> : null}
        {discount ? <RegisterRow title="Discount" amount={`− ${formatMoney(discount, currency)}`} /> : null}
        {tax ? <RegisterRow title="Tax" amount={formatMoney(tax, currency)} /> : null}
        <RegisterRow title="Total" amount={formatMoney(total, currency)} strong />
        {paid ? <RegisterRow title="Paid" amount={formatMoney(paid, currency)} /> : null}
        {credited ? <RegisterRow title="Credited" amount={formatMoney(credited, currency)} /> : null}
        {slices && slices.length > 1 ? (
          <ExpandRow
            title="Divisions"
            caption={`${slices.length} units`}
            facts={divisionFacts}
            expanded={divisionsOpen}
            onToggle={() => setDivisionsOpen((v) => !v)}
          />
        ) : null}
      </Card>
      <DetailsCard rows={invoiceDetails(invoice, singleDivision)} notes={invoice.notes} />
      {!hideCostAndMargin && journalLines && journalLines.length > 0 ? <CollapsibleJournal lines={journalLines} currency={currency} /> : null}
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
  const fallbackTitle = detail?.invoice.docType === 'SC' ? 'Credit Note' : 'Sales Invoice';

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.header}><PageHeader title={detail?.invoice.invoiceNumber ?? fallbackTitle} back /></View>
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
  voided: { color: colors.muted, textDecorationLine: 'line-through' },
  actions: { flexDirection: 'row', gap: space.sm },
  grow: { flex: 1 },
});
