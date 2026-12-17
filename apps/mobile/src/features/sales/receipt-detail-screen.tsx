import { useLocalSearchParams, useRouter } from 'expo-router';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import { savedData } from '../../core/saved-data';
import { Card } from '../../design/card';
import { DetailsCard, type FactItem } from '../../design/expand-row';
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
import { receiptFacts, type ReceiptDetail } from './receipt-detail';
import { receiptBadge } from './sales-register';
import { useReceiptDetail } from './sales.api';

function Headline({ receipt, currency }: { receipt: ReceiptDetail['receipt']; currency: string }) {
  const badge = receiptBadge(receipt);
  const refund = receipt.docType === 'RSR';
  const cash = readMinor(receipt.cashAmount);
  const wht = readMinor(receipt.whtAmount);
  const settled = receipt.totalSettled !== undefined ? readMinor(receipt.totalSettled) : cash + wht;

  return (
    <View style={styles.headline} accessible>
      <View style={styles.meta}>
        <StatusBadge label={badge.label} tone={badge.tone} />
        <Text style={font.small}>{friendlyDate(receipt.receiptDate)}</Text>
      </View>
      <Text style={styles.caption}>{refund ? 'Refund paid' : 'Amount received'}</Text>
      <Text style={[styles.amount, receipt.status === 'voided' && styles.voided]}>
        {formatMoney(settled, currency)}
      </Text>
    </View>
  );
}

function ReceiptBody({ org, receipt, customer, allocations, journalLines }: ReceiptDetail) {
  const router = useRouter();
  const { session } = useWorkspace();
  const access = accessFor(session);
  const currency = (org?.currency || 'PKR').toUpperCase();
  const cash = readMinor(receipt.cashAmount);
  const withheld = readMinor(receipt.whtAmount);
  const unapplied = readMinor(receipt.unallocated);
  const units = [...new Set(allocations.map((a) => a.unitName).filter(Boolean))];
  const showUnit = units.length > 1 || (units.length === 1 && units[0] !== 'General');
  const detailRows: FactItem[] = receipt.reference.trim() ? [{ label: 'Reference', value: receipt.reference.trim() }] : [];
  const invoiceCount = new Set(allocations.map((a) => a.invoiceNumber)).size;

  const viewCustomer = () => router.push({ pathname: '/customer-detail', params: { customerId: customer.id } });
  const viewInvoice = (invoiceId: string) => router.push({ pathname: '/invoice-detail', params: { invoiceId } });

  return (
    <>
      <Card>
        <Headline receipt={receipt} currency={currency} />
        <RegisterRow
          title={customer.name}
          detail={customer.phone}
          onPress={access.customers && access.khata && customer.id ? viewCustomer : undefined}
        />
      </Card>
      <SharePdf kind="receipt" id={receipt.id} label="Share PDF" size="md" />
      <Card>
        <SectionTitle title="Paid against" detail={invoiceCount > 0 ? `${invoiceCount} ${invoiceCount === 1 ? 'invoice' : 'invoices'}` : undefined} />
        {allocations.map((allocation, index) => (
          <RegisterRow
            key={allocation.invoiceId ? `${allocation.invoiceId}-${allocation.unitName ?? ''}-${index}` : `${allocation.invoiceNumber}-${index}`}
            title={allocation.invoiceNumber}
            detail={showUnit ? allocation.unitName : undefined}
            amount={formatMajorMoney(allocation.allocated, currency)}
            onPress={access.invoices && allocation.invoiceId ? () => viewInvoice(allocation.invoiceId ?? '') : undefined}
          />
        ))}
        {allocations.length === 0 && unapplied === 0n ? <ScreenState title="Not applied to an invoice" /> : null}
        {unapplied > 0n ? <RegisterRow title="Not yet applied" amount={formatMoney(unapplied, currency)} tone="positive" /> : null}
      </Card>
      <Card>
        <SectionTitle title="Payment" />
        {receiptFacts(receipt).map((fact) => (
          <RegisterRow key={fact.label} title={fact.label} caption={fact.value} />
        ))}
        {withheld > 0n ? <RegisterRow title="Cash received" amount={formatMoney(cash, currency)} /> : null}
        {withheld > 0n ? <RegisterRow title="Tax withheld" amount={formatMoney(withheld, currency)} /> : null}
      </Card>
      <DetailsCard rows={detailRows} notes={receipt.notes} />
      {journalLines && journalLines.length > 0 ? <CollapsibleJournal lines={journalLines} currency={currency} /> : null}
    </>
  );
}

export function ReceiptDetailScreen() {
  const { online } = useWorkspace();
  const { receiptId } = useLocalSearchParams<{ receiptId?: string }>();
  const validId = z.string().uuid().safeParse(receiptId).data;
  const query = useReceiptDetail(validId ?? '');
  const detail = savedData(query.data, query.error);

  const refresh = () => void query.refetch();

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.header}><PageHeader title={detail?.receipt.voucherNo ?? 'Receipt'} back /></View>
      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={online && validId ? <RefreshControl refreshing={query.isRefetching} onRefresh={refresh} tintColor={colors.accent} /> : undefined}
      >
        {!validId ? <ScreenState title="Receipt unavailable" detail="Choose a receipt from the list." /> : null}
        {validId ? <QueryState offline={!online} cached={Boolean(detail)} busy={query.isPending} error={query.error} retry={refresh} /> : null}
        {detail ? <ReceiptBody {...detail} /> : null}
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
  voided: { color: colors.muted, textDecorationLine: 'line-through' },
});
