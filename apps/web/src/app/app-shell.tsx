import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Toaster } from 'sonner';
import { QueryErrorState } from '../components/ui/query-error-state';
import { SidebarLayout } from '../components/ui/sidebar-layout';
import { AuthGatePage } from '../features/auth/auth-gate-page';
import { workspaceScope } from '../features/auth/auth.api';
import { useSessionQuery, useSignOutMutation } from '../features/auth/auth.queries';
import { useKhataOverview } from '../features/khata/khata.queries';
import { FALLBACK_SMART_SETTINGS } from '../features/settings/smart-settings.api';
import { useSmartSettings } from '../features/settings/smart-settings.queries';
import { AppMobileHeader } from './app-mobile-header';
import { CommandPalette } from './command-palette';
import { DesktopSidebar, fiscalLabelKey } from './desktop-sidebar';
import { MobileBottomNav } from './mobile-bottom-nav';
import type { AppSection, NavParams } from './nav-items';
import { prefetchCoreSections } from './section-loaders';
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
import { useMediaQuery } from './use-media-query';
import { usePaletteHotkey } from './use-palette-hotkey';
import { useSettingsReturnMemory } from './use-settings-return-memory';

const KHATA_DEPENDENT_SECTIONS = new Set<AppSection>(['khata', 'pos', 'accounting', 'accounting-coa']);

export function AppShell() {
  const { activeSection, displaySection, navParams, navSeq, isNavigating, navigate, navigateToUrl, clearAction } = useAppNavigation();
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);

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

  useEffect(() => {
    if (!hasWorkspace) {
      return;
    }

    let cancelPrefetch: (() => void) | null = null;
    const delayTimer = globalThis.setTimeout(() => {
      if ('requestIdleCallback' in window) {
        const idleId = window.requestIdleCallback(() => {
          cancelPrefetch = prefetchCoreSections();
        });

        cancelPrefetch = () => window.cancelIdleCallback(idleId);
      } else {
        cancelPrefetch = prefetchCoreSections();
      }
    }, 2000);

    return () => {
      globalThis.clearTimeout(delayTimer);
      cancelPrefetch?.();
    };
  }, [hasWorkspace]);

  const orgName = sessionQuery.data?.organization?.name ?? 'TezAccount';
  const fiscalMode = sessionQuery.data?.organization?.fiscalMode ?? 'off';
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

  if (sessionQuery.isPending) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-ui-bg-subtle text-sm text-ui-fg-muted">
        {t('shell.verifyingSession')}
      </div>
    );
  }

  if (!sessionQuery.isError && !hasWorkspace) {
    return (
      <>
        <AuthGatePage session={sessionQuery.data ?? null} />
        <Toaster richColors position={isMobile ? 'top-center' : 'bottom-right'} mobileOffset={{ top: 12, right: 12, left: 12 }} theme={isDark ? 'dark' : 'light'} />
      </>
    );
  }

  const isPos = activeSection === 'pos' && !reviewAsOf;

  return (
    <ActiveOrganization.Provider key={orgId} value={sessionQuery.data?.organization ?? null}>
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

        <SectionErrorBoundary resetKey={`${activeSection}-${navSeq}`}>
          <SectionRouter
            activeSection={activeSection}
            navParams={navParams}
            navSeq={navSeq}
            khataData={khataQuery.data}
            khataLoading={needsKhataData && khataQuery.isPending && !khataQuery.data}
            onNavigate={handleNavigate}
            onConsumeAction={clearAction}
          />
        </SectionErrorBoundary>
      </SidebarLayout>

      <CommandPalette
        isOpen={isPaletteOpen}
        modules={modules}
        onClose={() => setIsPaletteOpen(false)}
        onNavigate={handleNavigate}
      />
      <Toaster richColors position={isPos || isMobile ? 'top-center' : 'bottom-right'} mobileOffset={{ top: 12, right: 12, left: 12 }} theme={isDark ? 'dark' : 'light'} />
    </ActiveOrganization.Provider>
  );
}
