import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../../design/button';
import { formatRupees } from '../../design/money';
import { friendlyDate } from '../../design/friendly-date';
import { StatusBadge } from '../../design/status-badge';
import { formatClock } from '../../design/time-ago';
import { colors, font, space } from '../../design/tokens';
import { cartSummary } from '../pos/pos-cart';
import type { QueuedSale } from '../pos/pos-queue';

interface SaleRowProps {
  sale: QueuedSale;
  online: boolean;
  onDismiss: (id: string) => void;
}

function saleStatus(sale: QueuedSale): { title: string; detail: string | null; tone: 'ok' | 'wait' | 'bad' } {
  switch (sale.status) {
    case 'synced':
      return { title: sale.invoiceNumber, detail: null, tone: 'ok' };
    case 'syncing':
      return { title: 'Syncing…', detail: null, tone: 'wait' };
    case 'pending':
      return { title: 'Saved on phone', detail: sale.lastError, tone: 'wait' };
    case 'rejected':
      return { title: 'Not accepted', detail: sale.reason, tone: 'bad' };
  }
}

export function SaleRow({ sale, online, onDismiss }: SaleRowProps) {
  const status = saleStatus(sale);
  const isCredit = (sale.saleType ?? sale.payload.saleType) === 'credit';
  const metaParts = [
    sale.customerName,
    sale.priceListName,
    friendlyDate(sale.payload.saleDate),
    formatClock(sale.createdAt),
  ].filter(Boolean);

  return (
    <View style={styles.row}>
      <View style={styles.header}>
        <View style={styles.info}>
          <Ionicons name={status.tone === 'ok' ? 'receipt-outline' : 'phone-portrait-outline'} size={16} color={colors.muted} />
          <Text style={[styles.title, status.tone === 'bad' && styles.bad]}>{status.title}</Text>
        </View>
        <View style={styles.right}>
          <Text style={styles.amount}>{formatRupees(sale.totalMinor)}</Text>
          {isCredit ? <StatusBadge label="Credit" tone="warn" /> : null}
        </View>
      </View>
      <Text style={font.small}>{cartSummary(sale.lines)}</Text>
      <Text style={font.small}>{metaParts.join(' · ')}</Text>
      {status.detail && (online || sale.status === 'rejected') ? <Text style={[font.small, status.tone === 'bad' && styles.bad]}>{status.detail}</Text> : null}
      {sale.status === 'rejected' ? (
        <Button label="Dismiss" size="sm" tone="secondary" onPress={() => onDismiss(sale.id)} style={styles.dismiss} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: 2, paddingHorizontal: space.lg, paddingVertical: space.md },
  header: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'space-between', alignItems: 'center' },
  info: { flexGrow: 1, flexBasis: '45%', flexDirection: 'row', gap: space.xs, alignItems: 'center' },
  right: { alignItems: 'flex-end', gap: 2, marginLeft: 'auto' },
  title: { ...font.label, flexShrink: 1 },
  bad: { color: colors.danger },
  amount: { ...font.money, textAlign: 'right' },
  dismiss: { alignSelf: 'flex-start', marginTop: space.xs },
});
