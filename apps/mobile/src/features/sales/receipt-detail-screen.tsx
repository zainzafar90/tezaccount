import { useLocalSearchParams, useRouter } from 'expo-router';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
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
import { receiptFacts, type ReceiptDetail } from './receipt-detail';
import { receiptBadge } from './sales-register';
import { useReceiptDetail } from './sales.api';

function Headline({ receipt }: Pick<ReceiptDetail, 'receipt'>) {
  const badge = receiptBadge(receipt);
  const refund = receipt.docType === 'RSR';

  return (
    <View style={styles.headline} accessible>
      <View style={styles.meta}>
        <StatusBadge label={badge.label} tone={badge.tone} />
        <Text style={font.small}>{friendlyDate(receipt.receiptDate)}</Text>
      </View>
      <Text style={styles.caption}>{refund ? 'Refund paid' : 'Amount received'}</Text>
      <Text style={[styles.amount, receipt.status === 'voided' && styles.voided]}>
        {formatRupees(readMinor(receipt.cashAmount))}
      </Text>
    </View>
  );
}

function ReceiptBody({ receipt, customer, allocations }: ReceiptDetail) {
  const router = useRouter();
  const { session } = useWorkspace();
  const access = accessFor(session);
  const withheld = readMinor(receipt.whtAmount);
  const unapplied = readMinor(receipt.unallocated);

  const viewCustomer = () => router.push({ pathname: '/customer-detail', params: { customerId: customer.id } });
  const viewInvoice = (invoiceId: string) => router.push({ pathname: '/invoice-detail', params: { invoiceId } });

  return (
    <>
      <Card>
        <Headline receipt={receipt} />
        <RegisterRow
          title={customer.name}
          detail={customer.phone}
          onPress={access.customers && access.khata && customer.id ? viewCustomer : undefined}
        />
      </Card>
      <SharePdf kind="receipt" id={receipt.id} label="Share PDF" size="md" />
      <Card>
        <SectionTitle title="Paid against" />
        {allocations.map((allocation, index) => (
          <RegisterRow
            key={allocation.invoiceId ?? `${allocation.invoiceNumber}-${index}`}
            title={allocation.invoiceNumber}
            amount={formatRupees(readMinor(allocation.allocated))}
            onPress={access.invoices && allocation.invoiceId ? () => viewInvoice(allocation.invoiceId ?? '') : undefined}
          />
        ))}
        {allocations.length === 0 ? <ScreenState title="Not applied to an invoice" /> : null}
      </Card>
      <Card>
        {receiptFacts(receipt).map((fact) => (
          <RegisterRow key={fact.label} title={fact.label} caption={fact.value} />
        ))}
        {withheld ? <RegisterRow title="Tax withheld" amount={formatRupees(withheld)} /> : null}
        {unapplied ? <RegisterRow title="Not yet applied" amount={formatRupees(unapplied)} tone="positive" /> : null}
      </Card>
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
