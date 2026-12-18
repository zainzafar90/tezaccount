import { lazy, Suspense, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Toaster } from 'sonner';
import { QueryErrorState } from '../components/ui/query-error-state';
import { SidebarLayout } from '../components/ui/sidebar-layout';
import { workspaceScope } from '../features/auth/auth.api';
import { useSessionQuery, useSignOutMutation } from '../features/auth/auth.queries';
import { readSessionShellHint } from '../features/auth/session-boot';
import { useKhataOverview } from '../features/khata/khata.queries';
import { FALLBACK_SMART_SETTINGS } from '../features/settings/smart-settings.api';
import { useSmartSettings } from '../features/settings/smart-settings.queries';
import { AppMobileHeader } from './app-mobile-header';
import { DesktopSidebar, fiscalLabelKey } from './desktop-sidebar';
import { LazyCommandPalette } from './lazy-command-palette';
import { MobileBottomNav } from './mobile-bottom-nav';
import type { AppSection, NavParams } from './nav-items';
import { scheduleCorePrefetch } from './section-loaders';
import { SectionSkeleton } from './section-skeleton';
import { ActiveOrganization, ReviewBanner } from './review-mode';
import { SectionErrorBoundary } from './section-error-boundary';
import { SectionRouter } from './section-router';
import { isSettingsSection } from './settings-nav';
import { readSettingsReturnUrl } from './settings-return';
import { SettingsSidebar } from './settings-sidebar';
import { useShellSummary } from './shell-summary.queries';
import { useTheme } from './theme-provider';
import { TopBar } from './top-bar';
import { useAppNavigation } from './url-state';
import { useAppUpdateToast } from './use-app-update-toast';
import { useMediaQuery } from './use-media-query';
import { usePaletteHotkey } from './use-palette-hotkey';
import { useSettingsReturnMemory } from './use-settings-return-memory';

const AuthGatePage = lazy(() => import('../features/auth/auth-gate-page').then((m) => ({ default: m.AuthGatePage })));
const KHATA_DEPENDENT_SECTIONS = new Set<AppSection>(['khata', 'pos', 'accounting', 'accounting-coa']);

export function AppShell() {
  const { activeSection, displaySection, navParams, navSeq, isNavigating, navigate, navigateToUrl, clearAction } = useAppNavigation();
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);
  const [shellHint] = useState(readSessionShellHint);

  const { t } = useTranslation('nav');
  const { isDark } = useTheme();
  const isMobile = useMediaQuery('(max-width: 639px)');
  const sessionQuery = useSessionQuery();
  const signOutMutation = useSignOutMutation();
  const reviewAsOf = sessionQuery.data?.organization?.reviewAsOf;
  const orgId = workspaceScope(sessionQuery.data);
  const hasWorkspace = Boolean(sessionQuery.data?.authenticated && sessionQuery.data.hasOrganization);
  const needsKhataData = KHATA_DEPENDENT_SECTIONS.has(activeSection) && !(reviewAsOf && activeSection === 'pos');
  const khataQuery = useKhataOverview(hasWorkspace && needsKhataData, { limit: 1, slim: true });
  const shellSummary = useShellSummary(hasWorkspace);
  const smartQuery = useSmartSettings(hasWorkspace, orgId);

  usePaletteHotkey(setIsPaletteOpen, setIsMobileSidebarOpen);
  useSettingsReturnMemory(activeSection, navSeq);
  useAppUpdateToast(!sessionQuery.isPending || Boolean(shellHint));

  useEffect(() => {
    if (!hasWorkspace) {
      return;
    }

    return scheduleCorePrefetch();
  }, [hasWorkspace]);

  const showBootShell = sessionQuery.isPending && Boolean(shellHint);
  const orgName = sessionQuery.data?.organization?.name ?? shellHint?.orgName ?? 'TezAccount';
  const fiscalMode = sessionQuery.data?.organization?.fiscalMode ?? shellHint?.fiscalMode ?? 'off';
  const fiscalKey = fiscalLabelKey(fiscalMode);
  const fiscalText = fiscalKey ? t(fiscalKey) : null;
  const atRiskLots = shellSummary.data?.atRiskLots ?? 0;
  const modules = smartQuery.data?.modules ?? FALLBACK_SMART_SETTINGS.modules;

  const isSettingsMode = isSettingsSection(displaySection);

  function handleNavigate(next: AppSection, params?: NavParams) {
    navigate(next, params);
    setIsMobileSidebarOpen(false);
  }

  function openPalette() {
    setIsMobileSidebarOpen(false);
    setIsPaletteOpen(true);
  }

  function leaveSettings() {
    navigateToUrl(readSettingsReturnUrl());
    setIsMobileSidebarOpen(false);
  }

  if (sessionQuery.isPending && !showBootShell) {
    return (
      <div role="status" className="min-h-dvh bg-ui-bg-subtle">
        <span className="sr-only">{t('shell.verifyingSession')}</span>
      </div>
    );
  }

  if (!sessionQuery.isPending && !sessionQuery.isError && !hasWorkspace) {
    return (
      <>
        <Suspense fallback={<div className="min-h-dvh bg-ui-bg-subtle" />}>
          <AuthGatePage session={sessionQuery.data ?? null} />
        </Suspense>
        <Toaster richColors position={isMobile ? 'top-center' : 'bottom-right'} mobileOffset={{ top: 12, right: 12, left: 12 }} theme={isDark ? 'dark' : 'light'} />
      </>
    );
  }

  const isPos = activeSection === 'pos' && !reviewAsOf;
  const providerKey = orgId || shellHint?.scope || '';
  let mainContent = (
    <SectionErrorBoundary resetKey={`${activeSection}-${navSeq}`}>
      <SectionRouter
        activeSection={activeSection} navParams={navParams} navSeq={navSeq}
        khataData={khataQuery.data} khataLoading={needsKhataData && khataQuery.isPending && !khataQuery.data}
        onNavigate={handleNavigate} onConsumeAction={clearAction}
      />
    </SectionErrorBoundary>
  );

  if (sessionQuery.isError) {
    mainContent = <QueryErrorState title={t('shell.apiUnreachable')} error={sessionQuery.error} onRetry={() => void sessionQuery.refetch()} />;
  } else if (showBootShell) {
    mainContent = <SectionSkeleton section={activeSection} label={t('shell.loadingWorkspace')} />;
  }

  return (
    <ActiveOrganization.Provider key={providerKey} value={sessionQuery.data?.organization ?? null}>
      <SidebarLayout
        fillViewport={isPos}
        isMobileSidebarOpen={isMobileSidebarOpen}
        onMobileSidebarChange={setIsMobileSidebarOpen}
        mobileHeader={<AppMobileHeader orgName={orgName} fiscalText={fiscalText} onSwitched={() => handleNavigate('dashboard')} />}
        isRailAllowed={!isSettingsMode}
        topBar={!isPos && <TopBar activeSection={displaySection} modules={modules} settingsTab={navParams.settingsTab} onNavigate={handleNavigate} />}
        renderSidebar={(isRail, onToggleRail) => (isSettingsMode ? (
          <SettingsSidebar
            activeSection={displaySection}
            settingsTab={navParams.settingsTab}
            workforce={modules.workforce}
            onBack={leaveSettings}
            onNavigate={handleNavigate}
          />
        ) : (
          <DesktopSidebar
            orgName={orgName} fiscalMode={fiscalMode} isRail={isRail} onToggleRail={onToggleRail}
            userEmail={sessionQuery.data?.user.email}
            canSignOut={Boolean(sessionQuery.data && !sessionQuery.data.devMode)}
            activeSection={displaySection}
            atRiskLots={atRiskLots}
            modules={modules}
            onSelectSection={(sec) => handleNavigate(sec)}
            onOpenCommandPalette={openPalette}
            onOrgSwitched={() => handleNavigate('dashboard')}
            onSignOut={() => void signOutMutation.mutateAsync()}
          />
        ))}
        mobileBottomNav={
          <MobileBottomNav
            activeSection={displaySection}
            atRiskLots={atRiskLots}
            modules={modules}
            onNavigate={handleNavigate}
          />
        }
      >
        <ReviewBanner />
        {isNavigating && (
          <div className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 animate-pulse bg-ui-bg-interactive" />
        )}

        {khataQuery.isError && (
          <div className="mb-4">
            <QueryErrorState
              title={t('shell.apiUnreachable')}
              error={khataQuery.error}
              onRetry={() => void khataQuery.refetch()}
            />
          </div>
        )}

        {mainContent}
      </SidebarLayout>

      <LazyCommandPalette isOpen={isPaletteOpen} modules={modules} onClose={() => setIsPaletteOpen(false)} onNavigate={handleNavigate} />
      <Toaster richColors position={isPos || isMobile ? 'top-center' : 'bottom-right'} mobileOffset={{ top: 12, right: 12, left: 12 }} theme={isDark ? 'dark' : 'light'} />
    </ActiveOrganization.Provider>
  );
}
