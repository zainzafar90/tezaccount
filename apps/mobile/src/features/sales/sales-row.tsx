import { useRouter } from 'expo-router';
import { paymentModeLabel } from '../../design/document-labels';
import { friendlyDate } from '../../design/friendly-date';
import { formatRupees, readMinor } from '../../design/money';
import { RegisterRow } from '../../design/register';
import { SharePdf } from '../sharing/share-pdf';
import { invoiceStatus, type SalesRow } from './sales-register';

export function SalesDocumentRow({ item }: { item: SalesRow }) {
  const router = useRouter();

  if (item.docType === 'SR') {
    const voided = item.status === 'voided';

    return (
      <RegisterRow
        title={item.customerName}
        detail={`${item.voucherNo} · ${friendlyDate(item.receiptDate)}`}
        amount={formatRupees(readMinor(item.cashAmount, item.cashAmountMinor))}
        badge={voided ? { label: 'Voided', tone: 'danger' } : { label: paymentModeLabel(item.paymentMode), tone: 'ok' }}
        tone={voided ? 'muted' : 'money'}
        trailing={<SharePdf kind="receipt" id={item.id} label={`Share Receipt ${item.voucherNo}`} compact />}
      />
    );
  }

  const { label, tone, total } = invoiceStatus(item);

  return (
    <RegisterRow
      title={item.customerName}
      detail={`${item.invoiceNumber} · ${friendlyDate(item.invoiceDate)}`}
      amount={formatRupees(total)}
      badge={{ label, tone }}
      tone={item.status === 'voided' ? 'muted' : 'money'}
      onPress={() => router.push({ pathname: '/invoice-detail', params: { invoiceId: item.id } })}
    />
  );
}
