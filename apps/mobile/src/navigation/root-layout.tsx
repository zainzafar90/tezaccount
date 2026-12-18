import { QueryClientProvider } from '@tanstack/react-query';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ToastProvider } from '../design/toast';
import { useInterFonts } from '../design/use-inter-fonts';
import { queryClient } from '../core/query-client';
import { startQueryCache } from '../core/query-cache-store';
import { SessionGate } from './session-gate';

const SPLASH_FALLBACK_MS = 400;

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export function RootLayout() {
  const fontsReady = useInterFonts();
  const [cacheReady, setCacheReady] = useState(false);
  const [sessionSettled, setSessionSettled] = useState(false);
  const [splashFallback, setSplashFallback] = useState(false);
  const splashHidden = useRef(false);

  const handleSessionSettled = useCallback(() => {
    setSessionSettled(true);
  }, []);

  useEffect(() => {
    const stop = startQueryCache(queryClient);

    setCacheReady(true);

    return stop;
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setSplashFallback(true), SPLASH_FALLBACK_MS);

    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!fontsReady || !cacheReady || (!sessionSettled && !splashFallback) || splashHidden.current) {
      return;
    }

    const frame = requestAnimationFrame(() => {
      if (splashHidden.current) {
        return;
      }

      splashHidden.current = true;
      void SplashScreen.hideAsync().catch(() => undefined);
    });

    return () => cancelAnimationFrame(frame);
  }, [fontsReady, cacheReady, sessionSettled, splashFallback]);

  if (!fontsReady || !cacheReady) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <StatusBar style="dark" />
          <SessionGate onSettled={handleSessionSettled} />
        </ToastProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
