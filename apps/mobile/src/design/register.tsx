import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ApiError, userMessage } from '../core/api-error';
import { Button, IconButton } from './button';
import { ScreenState } from './screen-state';
import { colors, CONTROL_HEIGHT, font, radius, space, TOUCH_MIN } from './tokens';

interface RowProps {
  title: string;
  detail?: string;
  amount?: string;
  caption?: string;
  tone?: RowTone;
  onPress?: () => void;
}

export type RowTone = 'money' | 'danger' | 'muted';

interface SegmentProps {
  options: readonly string[];
  value: string;
  onChange: (value: string) => void;
}

interface StateProps {
  error?: unknown;
  busy?: boolean;
  retry?: () => void;
  offline?: boolean;
}

export function PageHeader({ title, back, children }: { title: string; back?: boolean; children?: ReactNode }) {
  const router = useRouter();

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  return (
    <View style={styles.header}>
      {back ? <IconButton icon="chevron-back" label="Go back" onPress={goBack} /> : null}
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {children}
    </View>
  );
}

export function RegisterRow({ title, detail, amount, caption, tone = 'money', onPress }: RowProps) {
  const content = (
    <>
      <View style={styles.info}>
        <Text style={font.label}>{title}</Text>
        {detail ? <Text style={font.small}>{detail}</Text> : null}
      </View>
      {amount || caption ? (
        <View style={styles.figure}>
          {amount ? <Text style={[styles.amount, toneStyles[tone]]}>{amount}</Text> : null}
          {caption ? <Text style={[styles.caption, tone === 'danger' && toneStyles.danger]}>{caption}</Text> : null}
        </View>
      ) : null}
      {onPress && !amount && !caption ? <Ionicons name="chevron-forward" size={19} color={colors.muted} /> : null}
    </>
  );

  if (!onPress) {
    return <View accessible style={styles.row}>{content}</View>;
  }

  return (
    <Pressable
      accessibilityLabel={[title, detail, amount, caption].filter(Boolean).join(', ')}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      onPress={onPress}
    >
      {content}
    </Pressable>
  );
}

export function Segments({ options, value, onChange }: SegmentProps) {
  return (
    <View style={styles.segments}>
      {options.map((option) => (
        <Pressable
          key={option}
          accessibilityRole="tab"
          accessibilityLabel={option}
          accessibilityState={{ selected: option === value }}
          onPress={() => onChange(option)}
          style={({ pressed }) => [styles.segment, option === value && styles.active, pressed && styles.pressed]}
        >
          <Text style={[styles.option, option === value && styles.accent]}>{option}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function QueryState({ busy, error, retry, offline }: StateProps) {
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
  header: { minHeight: CONTROL_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: space.xs },
  title: { ...font.title, flex: 1 },
  row: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
    alignItems: 'center',
    paddingVertical: space.lg,
    borderBottomColor: colors.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  info: { flexGrow: 1, flexBasis: '45%', gap: space.xs },
  figure: { marginLeft: 'auto', maxWidth: '100%', gap: space.xs },
  amount: { ...font.money, color: colors.accentText, textAlign: 'right' },
  caption: { ...font.small, textAlign: 'right' },
  segments: { flexDirection: 'row', padding: space.xs, backgroundColor: colors.surface, borderRadius: radius.md },
  segment: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: TOUCH_MIN, borderRadius: radius.sm },
  active: { backgroundColor: colors.bg },
  option: { ...font.label, fontSize: 15, color: colors.subtle, textAlign: 'center' },
  accent: { color: colors.accentText },
  pressed: { backgroundColor: colors.accentSoft },
});

const toneStyles = StyleSheet.create({
  money: { color: colors.accentText },
  danger: { color: colors.danger },
  muted: { color: colors.muted },
});
