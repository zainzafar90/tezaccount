import { useEffect, useState } from 'react';
import { Languages, Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Toaster } from 'sonner';
import { QueryErrorState } from '../components/ui/query-error-state';
import { SidebarLayout } from '../components/ui/sidebar-layout';
import { AuthGatePage } from '../features/auth/auth-gate-page';
import { workspaceScope } from '../features/auth/auth.api';
import { useSessionQuery, useSignOutMutation } from '../features/auth/auth.queries';
import { useKhataOverview } from '../features/khata/khata.queries';
import { OrganizationSwitcher } from '../features/organizations/organization-switcher';
import { FALLBACK_SMART_SETTINGS } from '../features/settings/smart-settings.api';
import { useSmartSettings } from '../features/settings/smart-settings.queries';
import { CommandPalette } from './command-palette';
import { DesktopSidebar, fiscalLabelKey } from './desktop-sidebar';
import { useLocale } from './locale-context';
import { MobileBottomNav } from './mobile-bottom-nav';
import type { AppSection, NavParams } from './nav-items';
import { prefetchCoreSections } from './section-loaders';
import { ActiveOrganization, ReviewBanner } from './review-mode';
import { SectionErrorBoundary } from './section-error-boundary';
import { SectionRouter } from './section-router';
import { useShellSummary } from './shell-summary.queries';
import { useTheme } from './theme-provider';
import { TopBar } from './top-bar';
import { useAppNavigation } from './url-state';

const KHATA_DEPENDENT_SECTIONS = new Set<AppSection>(['khata', 'pos', 'warranty', 'accounting', 'accounting-coa']);

export function AppShell() {
  const { activeSection, displaySection, navParams, navSeq, isNavigating, navigate, clearAction } = useAppNavigation();
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);
  const [lastNonSettingsTarget, setLastNonSettingsTarget] = useState<{ section: AppSection; params?: NavParams }>(() => ({
    section: activeSection === 'settings' ? 'dashboard' : activeSection,
    params: activeSection === 'settings' ? undefined : navParams,
  }));

  const { t } = useTranslation('nav');
  const { shortLabel, cycleLocale } = useLocale();
  const { isDark, toggleTheme } = useTheme();
  const sessionQuery = useSessionQuery();
  const signOutMutation = useSignOutMutation();
  const reviewAsOf = sessionQuery.data?.organization?.reviewAsOf;
  const orgId = workspaceScope(sessionQuery.data);
  const hasWorkspace = Boolean(sessionQuery.data?.authenticated && sessionQuery.data.hasOrganization);
  const needsKhataData = KHATA_DEPENDENT_SECTIONS.has(activeSection) && !(reviewAsOf && activeSection === 'pos');
  const khataQuery = useKhataOverview(hasWorkspace && needsKhataData, { limit: 1, slim: true });
  const shellSummary = useShellSummary(hasWorkspace);
  const smartQuery = useSmartSettings(hasWorkspace, orgId);

  useEffect(() => {
    if (activeSection !== 'settings') {
      setLastNonSettingsTarget({ section: activeSection, params: navParams });
    }
  }, [activeSection, navParams]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setIsMobileSidebarOpen(false);
        setIsPaletteOpen((prev) => !prev);
      } else if (event.key === 'Escape') {
        setIsPaletteOpen(false);
      }
    }

    window.addEventListener('keydown', handleKeyDown);

    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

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

  function openCommandPalette() {
    setIsMobileSidebarOpen(false);
    setIsPaletteOpen(true);
  }

  function handleNavigate(next: AppSection, params?: NavParams) {
    navigate(next, params);
    setIsMobileSidebarOpen(false);
  }

  if (sessionQuery.isPending) {
    return (
      <div className="flex min-h-dvh items-center justify-center text-sm text-zinc-500 dark:text-zinc-400">
        {t('shell.verifyingSession')}
      </div>
    );
  }

  if (!sessionQuery.isError && !hasWorkspace) {
    return (
      <>
        <AuthGatePage session={sessionQuery.data ?? null} />
        <Toaster richColors position="bottom-right" mobileOffset={{ bottom: 80, right: 12, left: 12 }} theme={isDark ? 'dark' : 'light'} />
      </>
    );
  }

  const isPos = activeSection === 'pos' && !reviewAsOf;
  const mobileHeader = (
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0 flex-1">
        <OrganizationSwitcher orgName={orgName} subtitle={fiscalText} compact onSwitched={() => handleNavigate('dashboard')} />
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button" onClick={cycleLocale} aria-label={t('shell.switchLanguage', { current: shortLabel })}
          className="inline-flex h-8 w-20 items-center justify-center gap-1 rounded-md bg-[var(--ui-bg-base)] px-2 text-xs font-medium text-[var(--ui-fg-base)] shadow-[var(--ui-shadow-btn-neutral)]"
        >
          <Languages className="size-3.5 shrink-0" /><span>{shortLabel}</span>
        </button>
        <button
          type="button" onClick={toggleTheme} aria-label={t('shell.toggleTheme')}
          className="inline-flex size-8 items-center justify-center rounded-md bg-[var(--ui-bg-base)] text-[var(--ui-fg-subtle)] shadow-[var(--ui-shadow-btn-neutral)]"
        >
          {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </button>
      </div>
    </div>
  );

  return (
    <ActiveOrganization.Provider key={orgId} value={sessionQuery.data?.organization ?? null}>
      <SidebarLayout
        fillViewport={isPos}
        isMobileSidebarOpen={isMobileSidebarOpen}
        onMobileSidebarChange={setIsMobileSidebarOpen}
        mobileHeader={mobileHeader}
        renderSidebar={(isRail, onToggleRail) => (
          <DesktopSidebar
            orgName={orgName} fiscalMode={fiscalMode} isRail={isRail} onToggleRail={onToggleRail}
            userEmail={sessionQuery.data?.user.email} canSignOut={Boolean(sessionQuery.data && !sessionQuery.data.devMode)}
            activeSection={displaySection} activeSettingsTab={navParams.settingsTab} backTarget={lastNonSettingsTarget}
            atRiskLots={atRiskLots} modules={modules} onSelectSection={(sec) => handleNavigate(sec)}
            onNavigate={handleNavigate} onOpenCommandPalette={openCommandPalette}
            onOrgSwitched={() => handleNavigate('dashboard')} onSignOut={() => void signOutMutation.mutateAsync()}
          />
        )}
        mobileBottomNav={
          <MobileBottomNav activeSection={displaySection} atRiskLots={atRiskLots} modules={modules} onNavigate={handleNavigate} />
        }
      >
        {!isPos && <TopBar activeSection={displaySection} modules={modules} onNavigate={handleNavigate} onOpenCommandPalette={openCommandPalette} />}

        <ReviewBanner />
        {isNavigating && <div className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 animate-pulse bg-emerald-500" />}

        {khataQuery.isError && (
          <div className="mb-4">
            <QueryErrorState title={t('shell.apiUnreachable')} error={khataQuery.error} onRetry={() => void khataQuery.refetch()} />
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
      <Toaster richColors position={isPos ? 'top-center' : 'bottom-right'} mobileOffset={{ bottom: 80, right: 12, left: 12 }} theme={isDark ? 'dark' : 'light'} />
    </ActiveOrganization.Provider>
  );
}
