import { QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ToastProvider } from '../design/toast';
import { useInterFonts } from '../design/use-inter-fonts';
import { queryClient } from '../core/query-client';
import { startQueryCache } from '../core/query-cache-store';
import { SessionGate } from './session-gate';

export function RootLayout() {
  const fontsReady = useInterFonts();
  const [cacheReady, setCacheReady] = useState(false);

  useEffect(() => {
    const stop = startQueryCache(queryClient);

    setCacheReady(true);

    return stop;
  }, []);

  if (!fontsReady || !cacheReady) {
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
