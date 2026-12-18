import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { useTranslation } from 'react-i18next';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppShell } from './app/app-shell';
import { installGlobalErrorHandlers } from './app/client-error-reporter';
import { LocaleProvider } from './app/locale-context';
import { parseNavUrl } from './app/nav-params';
import { attachQueryCachePersistence } from './app/query-cache-idb';
import { SectionErrorBoundary } from './app/section-error-boundary';
import { prefetchSection } from './app/section-loaders';
import { registerAppServiceWorker } from './app/sw-register';
import { ThemeProvider } from './app/theme-provider';
import { readSessionShellHint } from './features/auth/session-boot';
import { applyDocumentLocale, ensureNamespaces, i18n, initStoredLocale, localeFromI18nCode } from './i18n';
import { namespacesForSection } from './i18n/section-namespaces';
import './index.css';

const PublicKhataPage = lazy(async () => {
  const [mod] = await Promise.all([
    import('./features/public-khata/public-khata-page'),
    ensureNamespaces(['ledger']),
  ]);

  return { default: mod.PublicKhataPage };
});

function LoadingStatementFallback() {
  const { t } = useTranslation('nav');

  return (
    <div className="flex min-h-dvh items-center justify-center text-sm text-ui-fg-muted">
      {t('shell.loadingStatement')}
    </div>
  );
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      refetchOnWindowFocus: false,
    },
  },
});

const publicMatch = window.location.pathname.match(/^\/khata\/([^/]+)\/?$/);
const publicToken = publicMatch?.[1] ? decodeURIComponent(publicMatch[1]) : null;
const rootElement = document.getElementById('root');

const initialSection = parseNavUrl(window.location.pathname, window.location.search).section;
const initialNamespaces = publicToken ? (['ledger'] as const) : namespacesForSection(initialSection);

void ensureNamespaces(initialNamespaces).catch(() => undefined);

if (!publicToken) {
  attachQueryCachePersistence(queryClient);
}

if (!publicToken && readSessionShellHint()) {
  prefetchSection(initialSection);
}

async function mountApp() {
  if (!rootElement) {
    return;
  }

  installGlobalErrorHandlers();
  registerAppServiceWorker();

  try {
    await initStoredLocale(initialSection === 'settings' ? ['settings'] : []);
  } catch {
    /* Fall back to bundled boot resources */
  }

  applyDocumentLocale(localeFromI18nCode(i18n.language));

  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <ThemeProvider>
        <LocaleProvider>
          <QueryClientProvider client={queryClient}>
            <SectionErrorBoundary resetKey="root">
              {publicToken ? (
                <Suspense fallback={<LoadingStatementFallback />}>
                  <PublicKhataPage token={publicToken} />
                </Suspense>
              ) : (
                <AppShell />
              )}
            </SectionErrorBoundary>
          </QueryClientProvider>
        </LocaleProvider>
      </ThemeProvider>
    </React.StrictMode>
  );
}

void mountApp();
