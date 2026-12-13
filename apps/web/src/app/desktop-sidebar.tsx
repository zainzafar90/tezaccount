import { useEffect, useState } from 'react';
import { Search, Settings } from 'lucide-react';
import { OrganizationSwitcher } from '../features/organizations/organization-switcher';
import { Sidebar, SidebarBody, SidebarHeader, SidebarItem, SidebarSection } from '../components/ui/sidebar';
import { cn } from '../components/ui/cn';
import type { SmartModulesDto } from '../features/settings/smart-settings.api';
import { useTranslation } from 'react-i18next';
import { DesktopSettingsSidebar } from './desktop-settings-sidebar';
import { DesktopSidebarGroup } from './desktop-sidebar-group';
import { DesktopSidebarFooter } from './desktop-sidebar-footer';
import { railFade } from './sidebar-rail-fade';
import { ERP_NAV_MENUS, findMenuKeyForSection, resolveNavHighlightSection, type AppSection, type NavigateFn, type NavKey, type NavParams } from './nav-items';
import { prefetchSection } from './section-loaders';

export type { AppSection } from './nav-items';

export interface DesktopSidebarProps {
  orgName: string;
  fiscalMode: string;
  userEmail?: string;
  canSignOut?: boolean;
  activeSection: AppSection;
  activeSettingsTab?: string;
  backTarget?: { section: AppSection; params?: NavParams };
  atRiskLots: number;
  modules: SmartModulesDto;
  onSelectSection: (section: AppSection) => void;
  onNavigate?: NavigateFn;
  onOpenCommandPalette?: () => void;
  onOrgSwitched?: () => void;
  onSignOut?: () => void;
  isRail?: boolean;
  onToggleRail?: () => void;
}

const FISCAL_LABEL_KEYS: Record<string, NavKey> = {
  live: 'fiscal.live',
  sandbox: 'fiscal.sandbox',
};

export function fiscalLabelKey(mode: string): NavKey | null {
  return FISCAL_LABEL_KEYS[mode] ?? null;
}

export function DesktopSidebar({
  orgName,
  fiscalMode,
  userEmail,
  canSignOut = false,
  activeSection,
  activeSettingsTab,
  backTarget,
  atRiskLots,
  modules,
  onSelectSection,
  onNavigate,
  onOpenCommandPalette,
  onOrgSwitched,
  onSignOut,
  isRail = false,
  onToggleRail,
}: DesktopSidebarProps) {
  const { t } = useTranslation('nav');
  const [openMenu, setOpenMenu] = useState<string | null>(() => findMenuKeyForSection(activeSection));

  useEffect(() => {
    const owner = findMenuKeyForSection(activeSection);

    if (owner) {
      setOpenMenu(owner);
    }
  }, [activeSection]);

  if (activeSection === 'settings' && onNavigate) {
    return (
      <DesktopSettingsSidebar
        activeSettingsTab={activeSettingsTab}
        backTarget={backTarget}
        userEmail={userEmail}
        canSignOut={canSignOut}
        isRail={isRail}
        onNavigate={onNavigate}
        onSignOut={onSignOut}
        onToggleRail={onToggleRail}
      />
    );
  }

  const highlightSection = resolveNavHighlightSection(activeSection);
  const visibleMenus = ERP_NAV_MENUS.filter((m) => !m.moduleKey || modules[m.moduleKey]);
  const fiscalKey = fiscalLabelKey(fiscalMode);

  /* Rail has no room for sub-items */
  function toggleGroup(key: string) {
    if (isRail) {
      setOpenMenu(key);
      onToggleRail?.();

      return;
    }

    setOpenMenu((prev) => (prev === key ? null : key));
  }

  return (
    <Sidebar>
      <SidebarHeader>
        <OrganizationSwitcher
          orgName={orgName}
          subtitle={fiscalKey ? t(fiscalKey) : null}
          iconOnly={isRail}
          onSwitched={onOrgSwitched}
        />
      </SidebarHeader>

      <SidebarBody>
        {onOpenCommandPalette && (
          <button
            type="button"
            onClick={onOpenCommandPalette}
            title={isRail ? t('topBar.jump') : undefined}
            className="flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-md px-2 text-start text-[13px]/5 font-medium text-[var(--ui-fg-subtle)] transition-colors hover:bg-[var(--ui-bg-subtle-hover)] hover:text-[var(--ui-fg-base)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
          >
            <Search className="size-4 shrink-0 text-[var(--ui-fg-muted)]" />
            <span className={cn('flex-1', railFade(isRail))}>{t('topBar.jump')}</span>
            <kbd className={cn('font-mono-num text-[11px] text-[var(--ui-fg-muted)]', railFade(isRail))}>⌘K</kbd>
          </button>
        )}

        <SidebarSection>
          {visibleMenus.map((menu) => {
            const Icon = menu.icon;

            if (menu.directSection) {
              const target = menu.directSection;
              const isCurrent = highlightSection === target;

              return (
                <div key={menu.key} onMouseEnter={() => prefetchSection(target)} onFocus={() => prefetchSection(target)}>
                  <SidebarItem
                    isCurrent={isCurrent}
                    title={isRail ? t(menu.labelKey) : undefined}
                    onClick={() => onSelectSection(target)}
                  >
                    <Icon className={cn('size-4 shrink-0', isCurrent ? 'text-emerald-600 dark:text-emerald-400' : 'text-[var(--ui-fg-muted)]')} />
                    <span className={railFade(isRail)}>{t(menu.labelKey)}</span>
                  </SidebarItem>
                </div>
              );
            }

            return (
              <DesktopSidebarGroup
                key={menu.key}
                groupKey={menu.key}
                icon={Icon}
                labelKey={menu.labelKey}
                items={(menu.children ?? []).filter((c) => !c.moduleKey || modules[c.moduleKey])}
                isExpanded={!isRail && openMenu === menu.key}
                isRail={isRail}
                highlightSection={highlightSection}
                atRiskLots={atRiskLots}
                onToggle={() => toggleGroup(menu.key)}
                onSelectSection={onSelectSection}
              />
            );
          })}
        </SidebarSection>
      </SidebarBody>

      <div className="px-3 pb-2" onMouseEnter={() => prefetchSection('settings')} onFocus={() => prefetchSection('settings')}>
        <SidebarItem
          data-sidebar-settings="true"
          title={isRail ? t('settingsMenu.title') : undefined}
          onClick={() => onSelectSection('settings')}
        >
          <Settings className="size-4 shrink-0 text-[var(--ui-fg-muted)]" />
          <span className={railFade(isRail)}>{t('settingsMenu.title')}</span>
        </SidebarItem>
      </div>

      <DesktopSidebarFooter
        userEmail={userEmail} canSignOut={canSignOut} isRail={isRail}
        onSignOut={onSignOut} onToggleRail={onToggleRail}
      />
    </Sidebar>
  );
}
