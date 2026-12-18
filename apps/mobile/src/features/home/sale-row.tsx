import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatRupees } from '../../design/money';
import { friendlyDate } from '../../design/friendly-date';
import { StatusBadge } from '../../design/status-badge';
import { formatClock } from '../../design/time-ago';
import { colors, font, radius, space, typeface } from '../../design/tokens';
import { cartSummary } from '../pos/pos-cart';
import type { QueuedSale } from '../pos/pos-queue';
import { friendlySaleError } from './home-data';

interface SaleRowProps {
  sale: QueuedSale;
  online: boolean;
  onDismiss: (id: string) => void;
}

function saleStatus(sale: QueuedSale): {
  label: string;
  detail: string | null;
  tone: 'ok' | 'wait' | 'bad';
  icon: 'receipt-outline' | 'cloud-upload-outline' | 'alert-circle-outline';
} {
  switch (sale.status) {
    case 'synced':
      return { label: sale.invoiceNumber, detail: null, tone: 'ok', icon: 'receipt-outline' };
    case 'syncing':
      return { label: 'Syncing…', detail: null, tone: 'wait', icon: 'cloud-upload-outline' };
    case 'pending':
      return { label: 'Saved on phone', detail: sale.lastError ? friendlySaleError(sale.lastError) : null, tone: 'wait', icon: 'cloud-upload-outline' };
    case 'rejected':
      return { label: 'Not posted', detail: friendlySaleError(sale.reason), tone: 'bad', icon: 'alert-circle-outline' };
  }
}

export function SaleRow({ sale, online, onDismiss }: SaleRowProps) {
  const status = saleStatus(sale);
  const isCredit = (sale.saleType ?? sale.payload.saleType) === 'credit';
  const items = cartSummary(sale.lines);
  const headline = sale.status === 'rejected' && items ? items : status.label;
  const metaParts = [
    sale.status === 'rejected' ? status.label : items || null,
    sale.customerName,
    sale.priceListName,
    friendlyDate(sale.payload.saleDate),
    formatClock(sale.createdAt),
  ].filter(Boolean);

  return (
    <View style={styles.row}>
      <View style={styles.top}>
        <View style={styles.left}>
          <Ionicons name={status.icon} size={16} color={status.tone === 'bad' ? colors.danger : colors.muted} />
          <Text numberOfLines={1} style={[styles.title, status.tone === 'bad' && styles.bad]}>{headline}</Text>
        </View>
        <Text style={styles.amount}>{formatRupees(sale.totalMinor)}</Text>
      </View>
      <View style={styles.mid}>
        <Text numberOfLines={1} style={styles.meta}>{metaParts.join(' · ')}</Text>
        {isCredit ? <StatusBadge label="Credit" tone="warn" /> : null}
        {sale.status === 'rejected' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss rejected sale"
            hitSlop={8}
            onPress={() => onDismiss(sale.id)}
            style={({ pressed }) => [styles.dismiss, pressed && styles.dismissPressed]}
          >
            <Text style={styles.dismissText}>Dismiss</Text>
          </Pressable>
        ) : null}
      </View>
      {status.detail && (online || sale.status === 'rejected') ? (
        <Text style={[font.small, status.tone === 'bad' && styles.bad]}>{status.detail}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: 4, paddingHorizontal: space.lg, paddingVertical: space.md },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  left: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  mid: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  title: { ...font.label, flexShrink: 1 },
  meta: { ...font.small, flex: 1 },
  bad: { color: colors.danger },
  amount: { ...font.money, ...typeface.semibold, textAlign: 'right' },
  dismiss: {
    paddingHorizontal: space.sm,
    paddingVertical: 3,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
  },
  dismissPressed: { backgroundColor: colors.surface },
  dismissText: { ...typeface.medium, fontSize: 12, lineHeight: 16, color: colors.subtle },
});
