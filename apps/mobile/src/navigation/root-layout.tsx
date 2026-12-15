import { QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ToastProvider } from '../design/toast';
import { useInterFonts } from '../design/use-inter-fonts';
import { queryClient } from '../core/query-client';
import { SessionGate } from './session-gate';

export function RootLayout() {
  const fontsReady = useInterFonts();

  if (!fontsReady) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <StatusBar style="dark" />
          <SessionGate />
        </ToastProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
