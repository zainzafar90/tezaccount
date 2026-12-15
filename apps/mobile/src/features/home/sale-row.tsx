import { StyleSheet, Text, View } from 'react-native';
import { formatRupees } from '../../design/money';
import { formatClock } from '../../design/time-ago';
import { colors, space } from '../../design/tokens';
import { cartSummary } from '../pos/pos-cart';
import type { QueuedSale } from '../pos/pos-queue';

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

export function SaleRow({ sale, onDismiss }: { sale: QueuedSale; onDismiss: (id: string) => void }) {
  const status = saleStatus(sale);

  return (
    <View style={styles.row}>
      <View style={styles.info}>
        <Text style={[styles.title, status.tone === 'wait' && styles.wait, status.tone === 'bad' && styles.bad]}>{status.title}</Text>
        <Text style={styles.items} numberOfLines={1}>{cartSummary(sale.lines)}</Text>
        {status.detail ? <Text style={styles.detail} numberOfLines={2}>{status.detail}</Text> : null}
        {sale.status === 'rejected' ? <Text style={styles.dismiss} onPress={() => onDismiss(sale.id)} accessibilityRole="button">Dismiss</Text> : null}
      </View>
      <View style={styles.right}>
        <Text style={styles.amount}>{formatRupees(sale.totalMinor)}</Text>
        <Text style={styles.time}>{formatClock(sale.createdAt)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  info: { flex: 1, gap: 2 },
  title: { fontSize: 15, fontWeight: '700', color: colors.text },
  wait: { color: colors.warn },
  bad: { color: colors.danger },
  items: { fontSize: 13, color: colors.muted },
  detail: { fontSize: 12, color: colors.subtle },
  dismiss: { marginTop: space.xs, fontSize: 13, fontWeight: '700', color: colors.accent },
  right: { alignItems: 'flex-end', gap: 2 },
  amount: { fontSize: 15, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  time: { fontSize: 12, color: colors.muted },
});
