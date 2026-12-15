import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Button } from '../../design/button';
import { formatTimeAgo } from '../../design/time-ago';
import { colors, font, space } from '../../design/tokens';

interface CatalogStatusProps {
  savedAt: number;
  productCount: number;
  isFetching: boolean;
  error: Error | null;
  onRetry: () => void;
}

export function CatalogStatus({ savedAt, productCount, isFetching, error, onRetry }: CatalogStatusProps) {
  const age = formatTimeAgo(savedAt, Date.now());
  const count = `${productCount} ${productCount === 1 ? 'product' : 'products'}`;

  return (
    <View style={styles.row}>
      {isFetching ? <ActivityIndicator color={colors.accent} /> : null}
      <Text style={font.small}>{error ? `Saved products · ${age}` : `${count} · updated ${age}`}</Text>
      {error ? <Button label="Retry" tone="quiet" onPress={onRetry} disabled={isFetching} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
});
