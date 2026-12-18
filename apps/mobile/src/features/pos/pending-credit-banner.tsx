import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { userMessage } from '../../core/api-error';
import { Button } from '../../design/button';
import { Card } from '../../design/card';
import { formatRupees } from '../../design/money';
import { Notice } from '../../design/screen-state';
import { useToast } from '../../design/toast';
import { colors, font, space, typeface } from '../../design/tokens';
import { creditSaleToastMessage } from './cash-feedback';
import { usePos } from './pos-provider';

export function PendingCreditBanner({ onResolved }: { onResolved?: () => void }) {
  const toast = useToast();
  const { pendingCredit, creditSubmitting, sync, retryPendingCredit, discardPendingCredit } = usePos();
  const [retryError, setRetryError] = useState<string | null>(null);

  if (!pendingCredit) {
    return null;
  }

  const paidMinor = BigInt(pendingCredit.tenderedMinor);
  const summary = paidMinor > 0n
    ? `${pendingCredit.customerName} · ${formatRupees(pendingCredit.totalMinor)} (paid ${formatRupees(paidMinor)})`
    : `${pendingCredit.customerName} · ${formatRupees(pendingCredit.totalMinor)}`;

  const handleRetry = async () => {
    setRetryError(null);

    try {
      const saved = await retryPendingCredit();

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toast(creditSaleToastMessage(saved.status === 'synced' ? saved.invoiceNumber : undefined), 'success');
      onResolved?.();
    } catch (failure) {
      setRetryError(userMessage(failure));
    }
  };

  const confirmDiscard = () => {
    Alert.alert(
      'Discard pending credit sale?',
      'Only discard if you have checked Sales Invoices and confirmed this sale was not posted.',
      [
        { text: 'Keep', style: 'cancel' },
        {
          text: 'Discard',
          style: 'destructive',
          onPress: () => {
            setRetryError(null);
            discardPendingCredit();
          },
        },
      ]
    );
  };

  return (
    <Card>
      <View style={styles.wrap}>
        <Text style={styles.heading}>Pending credit sale</Text>
        <Text style={font.label}>{summary}</Text>
        <Text style={font.small}>
          The last credit sale did not confirm. Retry to safely check or finish it without double-charging.
        </Text>
        {retryError ? <Notice message={retryError} /> : null}
        <View style={styles.actions}>
          <Button
            label={sync.online ? 'Retry credit sale' : 'Offline — retry when online'}
            size="sm"
            busy={creditSubmitting}
            disabled={!sync.online || creditSubmitting}
            onPress={() => void handleRetry()}
            style={styles.primary}
          />
          <Button label="Discard" size="sm" tone="danger" disabled={creditSubmitting} onPress={confirmDiscard} />
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: space.lg, gap: space.sm, backgroundColor: colors.warnSoft },
  heading: { ...font.heading, ...typeface.semibold, color: colors.warn },
  actions: { flexDirection: 'row', gap: space.sm, paddingTop: space.xs },
  primary: { flex: 1 },
});
