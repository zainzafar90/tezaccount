import { useRouter } from 'expo-router';
import { friendlyDate } from '../../design/friendly-date';
import { formatRupees, readMinor } from '../../design/money';
import { RegisterRow } from '../../design/register';
import { SharePdf } from '../sharing/share-pdf';
import { invoiceStatus, receiptBadge, type SalesRow } from './sales-register';

export function SalesDocumentRow({ item }: { item: SalesRow }) {
  const router = useRouter();

  if ('voucherNo' in item) {
    const voided = item.status === 'voided';
    const settled = item.totalSettled ?? item.cashAmount;
    const amount = formatRupees(readMinor(settled, item.totalSettled ? undefined : item.cashAmountMinor));

    return (
      <RegisterRow
        title={item.customerName}
        detail={`${item.voucherNo} · ${friendlyDate(item.receiptDate)}`}
        amount={item.docType === 'RSR' ? `− ${amount}` : amount}
        badge={receiptBadge(item)}
        tone={voided ? 'muted' : 'money'}
        trailing={<SharePdf kind="receipt" id={item.id} label={`Share Receipt ${item.voucherNo}`} compact />}
        onPress={() => router.push({ pathname: '/receipt-detail', params: { receiptId: item.id } })}
      />
    );
  }

  const { label, tone, total } = invoiceStatus(item);
  const overdue = Boolean(item.daysPastDue && item.daysPastDue > 0);

  return (
    <RegisterRow
      title={item.customerName}
      detail={`${item.invoiceNumber} · ${friendlyDate(item.invoiceDate)}`}
      amount={formatRupees(total)}
      badge={{ label, tone: overdue && tone === 'warn' ? 'danger' : tone }}
      tone={item.status === 'voided' ? 'muted' : 'money'}
      onPress={() => router.push({ pathname: '/invoice-detail', params: { invoiceId: item.id } })}
    />
  );
}
