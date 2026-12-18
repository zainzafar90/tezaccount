import Ionicons from '@expo/vector-icons/Ionicons';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';
import { colors, radius, space, typeface } from './tokens';

const TOAST_MS = 3_500;

export type ToastTone = 'info' | 'success' | 'error';

type ShowToast = (message: string, tone?: ToastTone) => void;

interface ToastEntry {
  id: number;
  message: string;
  tone: ToastTone;
}

const ToastContext = createContext<ShowToast | null>(null);

function toastIcon(tone: ToastTone): 'checkmark-circle' | 'alert-circle' | null {
  if (tone === 'success') {
    return 'checkmark-circle';
  }

  if (tone === 'error') {
    return 'alert-circle';
  }

  return null;
}

function ToastOverlay({ children }: { children: ReactNode }) {
  if (Platform.OS === 'ios') {
    return <FullWindowOverlay>{children}</FullWindowOverlay>;
  }

  return <>{children}</>;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const nextIdRef = useRef(0);
  const [toast, setToast] = useState<ToastEntry | null>(null);

  const show = useCallback<ShowToast>((message, tone = 'info') => {
    nextIdRef.current += 1;
    setToast({ id: nextIdRef.current, message, tone });
  }, []);

  useEffect(() => {
    if (!toast) {
      return;
    }

    const timer = setTimeout(() => setToast(null), TOAST_MS);

    return () => clearTimeout(timer);
  }, [toast]);

  const icon = toast ? toastIcon(toast.tone) : null;

  return (
    <ToastContext.Provider value={show}>
      <View style={styles.root}>
        {children}
        {toast ? (
          <ToastOverlay>
            <View pointerEvents="none" collapsable={false} style={[styles.wrap, { top: insets.top + space.md }]}>
              <View style={[styles.pill, toast.tone === 'success' && styles.success, toast.tone === 'error' && styles.error]}>
                {icon ? <Ionicons name={icon} size={18} color="#ffffff" /> : null}
                <Text accessibilityLiveRegion="polite" style={styles.toast}>{toast.message}</Text>
              </View>
            </View>
          </ToastOverlay>
        ) : null}
      </View>
    </ToastContext.Provider>
  );
}

export function useToast(): ShowToast {
  const show = useContext(ToastContext);

  if (!show) {
    throw new Error('useToast must be used inside ToastProvider');
  }

  return show;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  wrap: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    alignItems: 'center',
    zIndex: 9999,
    elevation: 48,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.text,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.lg,
    maxWidth: '100%',
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 48,
  },
  success: { backgroundColor: colors.accentPressed },
  error: { backgroundColor: colors.dangerText },
  toast: {
    color: '#ffffff',
    fontSize: 14,
    lineHeight: 20,
    ...typeface.semibold,
    flexShrink: 1,
  },
});
