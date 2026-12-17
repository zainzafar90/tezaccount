import { useLocalSearchParams, useRouter } from 'expo-router';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import { savedData } from '../../core/saved-data';
import { Card } from '../../design/card';
import { DetailsCard, type FactItem } from '../../design/expand-row';
import { documentStatusLabel, documentStatusTone } from '../../design/document-labels';
import { friendlyDate } from '../../design/friendly-date';
import { CollapsibleJournal } from '../../design/journal-card';
import { formatMajorMoney } from '../../design/money';
import { PageHeader, QueryState, RegisterRow, SectionTitle } from '../../design/register';
import { Screen } from '../../design/screen';
import { ScreenState } from '../../design/screen-state';
import { StatusBadge } from '../../design/status-badge';
import { colors, font, space, typeface } from '../../design/tokens';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import { SharePdf } from '../sharing/share-pdf';
import { supplierPaymentFacts } from './purchase-detail-facts';
import type { SupplierPaymentDetail } from './purchase-detail.schemas';
import { useSupplierPaymentDetail } from './purchases.api';

function PaymentHeadline({ payment, baseCurrency }: { payment: SupplierPaymentDetail['payment']; baseCurrency: string }) {
  const status = payment.status || 'posted';
  const isVoided = status === 'voided';
  const docCcy = payment.currencyCode.toUpperCase();
  const isForeign = docCcy !== baseCurrency;

  return (
    <View style={styles.headline} accessible>
      <View style={styles.meta}>
        <StatusBadge label={documentStatusLabel(status)} tone={documentStatusTone(status)} />
        <Text style={font.small}>{friendlyDate(payment.paymentDate)}</Text>
      </View>
      <Text style={styles.caption}>Amount paid</Text>
      <Text style={[styles.amount, isVoided && styles.voided]}>
        {formatMajorMoney(payment.totalSettled, baseCurrency)}
      </Text>
      {isForeign ? (
        <Text style={font.small}>{formatMajorMoney(payment.cashAmountTxn, docCcy)} at {payment.exchangeRate}</Text>
      ) : null}
    </View>
  );
}

function PaymentBody({ org, payment, supplier, allocations, journalLines }: SupplierPaymentDetail) {
  const router = useRouter();
  const { session } = useWorkspace();
  const access = accessFor(session);
  const baseCurrency = (org?.currency || 'PKR').toUpperCase();
  const units = [...new Set(allocations.map((a) => a.unitName).filter(Boolean))];
  const showUnit = units.length > 1 || (units.length === 1 && units[0] !== 'General');
  const billCount = new Set(allocations.map((a) => a.billNumber)).size;
  const detailRows: FactItem[] = payment.reference.trim() ? [{ label: 'Reference', value: payment.reference.trim() }] : [];
  const fx = payment.realizedFxGainLoss;

  const viewSupplier = () => router.push({ pathname: '/supplier-detail', params: { supplierId: supplier.id } });
  const viewBill = (billId: string) => router.push({ pathname: '/supplier-bill-detail', params: { billId } });

  return (
    <>
      <Card>
        <PaymentHeadline payment={payment} baseCurrency={baseCurrency} />
        <RegisterRow
          title={supplier.name}
          detail={supplier.phone}
          onPress={access.suppliers && access.cost && supplier.id ? viewSupplier : undefined}
        />
      </Card>
      <SharePdf kind="supplier-payment" id={payment.id} label="Share PDF" size="md" />
      <Card>
        <SectionTitle
          title="Paid against bills"
          detail={billCount > 0 ? `${billCount} ${billCount === 1 ? 'bill' : 'bills'}` : undefined}
        />
        {allocations.map((alloc, idx) => (
          <RegisterRow
            key={alloc.billId ? `${alloc.billId}-${alloc.unitName}-${idx}` : `${alloc.billNumber}-${idx}`}
            title={alloc.billNumber}
            detail={showUnit ? alloc.unitName : undefined}
            amount={formatMajorMoney(alloc.allocated, baseCurrency)}
            onPress={access.bills && alloc.billId ? () => viewBill(alloc.billId ?? '') : undefined}
          />
        ))}
        {allocations.length === 0 && payment.unallocated === 0 ? <ScreenState title="Not applied to a bill" /> : null}
        {payment.unallocated > 0 ? (
          <RegisterRow title="Not yet applied" amount={formatMajorMoney(payment.unallocated, baseCurrency)} tone="positive" />
        ) : null}
      </Card>
      <Card>
        <SectionTitle title="Payment" />
        {supplierPaymentFacts(payment).map((fact) => (
          <RegisterRow key={fact.label} title={fact.label} caption={fact.value} />
        ))}
        {payment.whtAmount > 0 ? <RegisterRow title="Cash paid" amount={formatMajorMoney(payment.cashAmount, baseCurrency)} /> : null}
        {payment.whtAmount > 0 ? <RegisterRow title="WHT deducted" amount={formatMajorMoney(payment.whtAmount, baseCurrency)} /> : null}
        {fx !== 0 ? (
          <RegisterRow
            title={fx > 0 ? 'FX gain' : 'FX loss'}
            amount={formatMajorMoney(Math.abs(fx), baseCurrency)}
            tone={fx > 0 ? 'positive' : 'danger'}
          />
        ) : null}
      </Card>
      <DetailsCard rows={detailRows} notes={payment.notes} />
      {journalLines.length > 0 ? <CollapsibleJournal lines={journalLines} currency={baseCurrency} /> : null}
    </>
  );
}

export function SupplierPaymentDetailScreen() {
  const { online } = useWorkspace();
  const { paymentId } = useLocalSearchParams<{ paymentId?: string }>();
  const validId = z.string().uuid().safeParse(paymentId).data;
  const query = useSupplierPaymentDetail(validId ?? '');
  const detail = savedData(query.data, query.error);

  const refresh = () => void query.refetch();

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.header}><PageHeader title={detail?.payment.voucherNo ?? 'Supplier Payment'} back /></View>
      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={online && validId ? <RefreshControl refreshing={query.isRefetching} onRefresh={refresh} tintColor={colors.accent} /> : undefined}
      >
        {!validId ? <ScreenState title="Payment unavailable" detail="Choose a Supplier Payment from the list." /> : null}
        {validId ? <QueryState offline={!online} cached={Boolean(detail)} busy={query.isPending} error={query.error} retry={refresh} /> : null}
        {detail ? <PaymentBody {...detail} /> : null}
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
