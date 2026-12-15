import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { paymentModeLabel } from '../../design/document-labels';
import { formatRupees, readMinor } from '../../design/money';
import { RegisterRow } from '../../design/register';
import { space } from '../../design/tokens';
import { SharePdf } from '../sharing/share-pdf';
import { invoiceStatus, type SalesRow } from './sales-register';

export function SalesDocumentRow({ item }: { item: SalesRow }) {
  const router = useRouter();
  const voided = item.status === 'voided';

  if (item.docType === 'SR') {
    return (
      <View style={styles.receipt}>
        <View style={styles.content}>
          <RegisterRow
            title={item.voucherNo}
            detail={`${item.customerName} · ${item.receiptDate}`}
            amount={formatRupees(readMinor(item.cashAmount, item.cashAmountMinor))}
            caption={voided ? 'Voided' : paymentModeLabel(item.paymentMode)}
            tone={voided ? 'muted' : 'money'}
          />
        </View>
        <SharePdf kind="receipt" id={item.id} label={`Share Receipt ${item.voucherNo}`} compact />
      </View>
    );
  }

  const { label, total } = invoiceStatus(item);

  return (
    <RegisterRow
      title={item.invoiceNumber}
      detail={`${item.customerName} · ${item.invoiceDate}`}
      amount={formatRupees(total)}
      caption={label}
      tone={voided ? 'muted' : 'money'}
      onPress={() => router.push({ pathname: '/invoice-detail', params: { invoiceId: item.id } })}
    />
  );
}

const styles = StyleSheet.create({
  receipt: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  content: { flex: 1 },
});
