import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ApiError, userMessage } from '../core/api-error';
import { Button, IconButton } from './button';
import { ScreenState } from './screen-state';
import { StatusBadge, type Badge } from './status-badge';
import { StaleNotice, SyncPill } from './sync-status';
import { colors, font, space, typeface } from './tokens';

export type RowTone = 'money' | 'positive' | 'credit' | 'danger' | 'muted';

interface RowProps {
  title: string;
  detail?: string;
  amount?: string;
  caption?: string;
  badge?: Badge;
  tone?: RowTone;
  strong?: boolean;
  trailing?: ReactNode;
  onPress?: () => void;
}

interface HeaderProps {
  title: string;
  back?: boolean;
  children?: ReactNode;
}

interface StateProps {
  error?: unknown;
  busy?: boolean;
  retry?: () => void;
  offline?: boolean;
  cached?: boolean;
}

export function PageHeader({ title, back, children }: HeaderProps) {
  const router = useRouter();

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  return (
    <View style={[styles.header, back && styles.stacked]}>
      {back ? <IconButton icon="chevron-back" label="Go back" onPress={goBack} /> : null}
      <Text accessibilityRole="header" numberOfLines={1} style={[styles.title, back && styles.small]}>{title}</Text>
      <SyncPill />
      {children}
    </View>
  );
}

export function SectionTitle({ title, detail, children }: { title: string; detail?: string; children?: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.info}>
        <Text accessibilityRole="header" style={font.heading}>{title}</Text>
        {detail ? <Text style={styles.sectionDetail}>{detail}</Text> : null}
      </View>
      {children}
    </View>
  );
}

function RowFigure({ amount, caption, badge, tone = 'money', strong }: RowProps) {
  if (!amount && !caption && !badge) {
    return null;
  }

  return (
    <View style={styles.figure}>
      {amount ? <Text style={[styles.amount, toneStyles[tone], strong && styles.strong]}>{amount}</Text> : null}
      {badge ? <StatusBadge {...badge} /> : null}
      {caption && !badge ? <Text style={[styles.caption, tone === 'danger' && toneStyles.danger]}>{caption}</Text> : null}
    </View>
  );
}

export function RegisterRow(props: RowProps) {
  const { title, detail, amount, caption, badge, strong, trailing, onPress } = props;
  const content = (
    <>
      <View style={styles.info}>
        <Text numberOfLines={1} style={[styles.rowTitle, strong && styles.strong]}>{title}</Text>
        {detail ? <Text numberOfLines={1} style={font.small}>{detail}</Text> : null}
      </View>
      <RowFigure {...props} />
      {trailing}
      {onPress && !amount && !caption && !badge && !trailing ? <Ionicons name="chevron-forward" size={16} color={colors.muted} /> : null}
    </>
  );

  if (!onPress) {
    return <View accessible style={styles.row}>{content}</View>;
  }

  return (
    <Pressable
      accessibilityLabel={[title, detail, amount, badge?.label ?? caption].filter(Boolean).join(', ')}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      onPress={onPress}
    >
      {content}
    </Pressable>
  );
}

export function QueryState({ busy, error, retry, offline, cached }: StateProps) {
  if (cached) {
    return error && !offline ? <StaleNotice retry={retry} /> : null;
  }

  if (offline) {
    return <ScreenState icon="cloud-offline-outline" title="Needs internet" detail="Reconnect to continue." />;
  }

  if (error) {
    const denied = error instanceof ApiError && error.status === 403;

    return (
      <ScreenState
        icon={denied ? 'lock-closed-outline' : 'alert-circle-outline'}
        title={denied ? 'Access restricted' : 'Can’t load this right now'}
        detail={userMessage(error)}
      >
        {retry ? <Button label="Retry" tone="secondary" onPress={retry} busy={busy} /> : null}
      </ScreenState>
    );
  }

  return busy ? <ScreenState busy title="Loading…" /> : null;
}

const styles = StyleSheet.create({
  header: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  stacked: { marginLeft: -space.md, gap: 0 },
  title: { ...font.title, flex: 1 },
  small: { fontSize: 18 },
  section: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  sectionDetail: { ...typeface.regular, fontSize: 13, lineHeight: 18, color: colors.subtle },
  row: { minHeight: 56, flexDirection: 'row', gap: space.md, alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: space.md },
  info: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { ...font.label },
  figure: { alignItems: 'flex-end', gap: 2, flexShrink: 0, maxWidth: '55%' },
  amount: { ...font.money, textAlign: 'right' },
  strong: { fontSize: 16, ...typeface.semibold },
  caption: { ...font.small, textAlign: 'right' },
  pressed: { backgroundColor: colors.surface },
});

const toneStyles = StyleSheet.create({
  money: { color: colors.text },
  positive: { color: colors.accentText },
  credit: { color: colors.credit },
  danger: { color: colors.danger },
  muted: { color: colors.muted },
});
