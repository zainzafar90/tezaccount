import { useCallback, useEffect, useState } from 'react';
import { Search, Settings } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { fetchDashboardOverview } from '../features/dashboard/dashboard.api';
import { fetchKhataOverview } from '../features/khata/khata.api';
import { OrganizationSwitcher } from '../features/organizations/organization-switcher';
import { Sidebar, SidebarBody, SidebarHeader, SidebarItem, SidebarSection } from '../components/ui/sidebar';
import type { SmartModulesDto } from '../features/settings/smart-settings.api';
import { DesktopSidebarGroup, railFade } from './desktop-sidebar-group';
import { DesktopSidebarFooter } from './desktop-sidebar-footer';
import { ERP_NAV_MENUS, findMenuKeyForSection, resolveNavHighlightSection, type AppSection, type NavKey } from './nav-items';
import { queryKeys } from './query-keys';
import { prefetchSection } from './section-loaders';
import { useHoverIntent } from './use-hover-intent';
import { useTenantPrefetch } from './use-tenant-query';

export type { AppSection } from './nav-items';

export interface DesktopSidebarProps {
  orgName: string;
  fiscalMode: string;
  userEmail?: string;
  canSignOut?: boolean;
  activeSection: AppSection;
  atRiskLots: number;
  modules: SmartModulesDto;
  onSelectSection: (section: AppSection) => void;
  onOpenCommandPalette: () => void;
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
  atRiskLots,
  modules,
  onSelectSection,
  onOpenCommandPalette,
  onOrgSwitched,
  onSignOut,
  isRail = false,
  onToggleRail,
}: DesktopSidebarProps) {
  const { t } = useTranslation('nav');
  const prefetch = useTenantPrefetch();
  const [openMenu, setOpenMenu] = useState<string | null>(() => findMenuKeyForSection(activeSection));

  const warmSectionData = useCallback(
    (section: AppSection) => {
      if (section === 'dashboard') {
        prefetch({
          queryKey: queryKeys.dashboard('executive', 'fy', 6, ''),
          queryFn: ({ signal }) => fetchDashboardOverview('executive', 'fy', 6, '', signal),
        });
      } else if (section === 'khata') {
        prefetch({
          queryKey: [...queryKeys.khata, 50, 0, '', 1, '', 0],
          branchScoped: false,
          queryFn: ({ signal }) => fetchKhataOverview({ limit: 50, offset: 0, q: '', slim: true, showZero: false }, signal),
        });
      }
    },
    [prefetch]
  );
  const warmDataHover = useHoverIntent(warmSectionData);

  const warmSectionHandlers = useCallback(
    (section: AppSection) => {
      const intent = warmDataHover(section);

      return {
        onMouseEnter: () => {
          prefetchSection(section);
          intent.onMouseEnter();
        },
        onMouseLeave: intent.onMouseLeave,
        onFocus: () => {
          prefetchSection(section);
          intent.onFocus();
        },
        onBlur: intent.onBlur,
      };
    },
    [warmDataHover]
  );

  useEffect(() => {
    const owner = findMenuKeyForSection(activeSection);

    if (owner) {
      setOpenMenu(owner);
    }
  }, [activeSection]);

  const highlightSection = resolveNavHighlightSection(activeSection);
  const visibleMenus = ERP_NAV_MENUS.filter((m) => !m.moduleKey || modules[m.moduleKey]);
  const fiscalKey = fiscalLabelKey(fiscalMode);
  const searchLabel = t('topBar.search');
  const settingsLabel = t('groups.settings');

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
        <OrganizationSwitcher orgName={orgName} subtitle={fiscalKey ? t(fiscalKey) : null} iconOnly={isRail} onSwitched={onOrgSwitched} />
      </SidebarHeader>

      <SidebarBody>
        <SidebarSection>
          <SidebarItem title={isRail ? searchLabel : undefined} onClick={onOpenCommandPalette}>
            <Search className="size-4 shrink-0" />
            <span className={railFade(isRail)}>{searchLabel}</span>
            <kbd className={`ms-auto font-sans text-xs text-ui-fg-muted max-lg:hidden ${railFade(isRail)}`}>⌘K</kbd>
          </SidebarItem>
        </SidebarSection>

        <SidebarSection>
          {visibleMenus.map((menu) => {
            const Icon = menu.icon;

            if (menu.directSection) {
              const target = menu.directSection;

              return (
                <div key={menu.key} {...warmSectionHandlers(target)}>
                  <SidebarItem
                    isCurrent={highlightSection === target}
                    title={isRail ? t(menu.labelKey) : undefined}
                    onClick={() => onSelectSection(target)}
                  >
                    <Icon className="size-4 shrink-0" />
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
                warmSectionHandlers={warmSectionHandlers}
              />
            );
          })}
        </SidebarSection>

        <div className="mt-auto" onMouseEnter={() => prefetchSection('settings')} onFocus={() => prefetchSection('settings')}>
          <SidebarItem data-settings-entry="true" title={isRail ? settingsLabel : undefined} onClick={() => onSelectSection('settings')}>
            <Settings className="size-4 shrink-0" />
            <span className={railFade(isRail)}>{settingsLabel}</span>
          </SidebarItem>
        </div>
      </SidebarBody>

      <DesktopSidebarFooter
        userEmail={userEmail}
        canSignOut={canSignOut}
        isRail={isRail}
        onSignOut={onSignOut}
        onToggleRail={onToggleRail}
      />
    </Sidebar>
  );
}
