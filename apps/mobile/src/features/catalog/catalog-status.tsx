import { StyleSheet, Text, View } from 'react-native';
import { formatTimeAgo } from '../../design/time-ago';
import { colors, space } from '../../design/tokens';

interface CatalogStatusProps {
  savedAt: number | undefined;
  productCount: number;
  isFetching: boolean;
  error: Error | null;
  onRetry: () => void;
}

function statusCopy({ savedAt, productCount, isFetching, error }: Omit<CatalogStatusProps, 'onRetry'>): { text: string; tone: 'muted' | 'warn' } {
  if (savedAt === undefined) {
    return error ? { text: `Could not load products: ${error.message}`, tone: 'warn' } : { text: 'Loading products…', tone: 'muted' };
  }

  const age = formatTimeAgo(savedAt, Date.now());

  if (error) {
    return { text: `Using saved products from ${age}`, tone: 'warn' };
  }

  return { text: isFetching ? 'Updating products…' : `${productCount} products · updated ${age}`, tone: 'muted' };
}

export function CatalogStatus(props: CatalogStatusProps) {
  const copy = statusCopy(props);

  return (
    <View style={styles.row}>
      <Text style={[styles.text, copy.tone === 'warn' && styles.warn]} numberOfLines={1}>{copy.text}</Text>
      {props.error ? <Text style={styles.retry} onPress={props.onRetry} accessibilityRole="button">Retry</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.sm },
  text: { flex: 1, fontSize: 12, color: colors.muted },
  warn: { color: colors.warn },
  retry: { fontSize: 13, fontWeight: '700', color: colors.accent, paddingVertical: space.xs },
});
