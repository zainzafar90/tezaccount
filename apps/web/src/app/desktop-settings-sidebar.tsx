import { useContext } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Sidebar, SidebarBody, SidebarHeader, SidebarHeading, SidebarItem, SidebarSection } from '../components/ui/sidebar';
import { cn } from '../components/ui/cn';
import {
  DEMO_SETTINGS_GROUPS,
  resolveSettingsTab,
  SETTINGS_ACCOUNTING_LINKS,
  SETTINGS_GROUPS,
} from '../features/settings/settings-nav';
import { DesktopSidebarFooter } from './desktop-sidebar-footer';
import type { AppSection, NavigateFn, NavParams } from './nav-items';
import { ActiveOrganization } from './review-mode';
import { prefetchSection } from './section-loaders';
import { railFade } from './sidebar-rail-fade';

export interface DesktopSettingsSidebarProps {
  activeSettingsTab?: string;
  backTarget?: { section: AppSection; params?: NavParams };
  userEmail?: string;
  canSignOut: boolean;
  isRail: boolean;
  onNavigate: NavigateFn;
  onSignOut?: () => void;
  onToggleRail?: () => void;
}

export function DesktopSettingsSidebar({
  activeSettingsTab,
  backTarget,
  userEmail,
  canSignOut,
  isRail,
  onNavigate,
  onSignOut,
  onToggleRail,
}: DesktopSettingsSidebarProps) {
  const { t } = useTranslation('settings');
  const isDemo = Boolean(useContext(ActiveOrganization)?.isolatedDemo);
  const groups = isDemo ? DEMO_SETTINGS_GROUPS : SETTINGS_GROUPS;
  const currentTab = resolveSettingsTab(groups, activeSettingsTab);
  const returnSection: AppSection = backTarget && backTarget.section !== 'settings' ? backTarget.section : 'dashboard';
  const returnParams = backTarget && backTarget.section !== 'settings' ? backTarget.params : undefined;

  return (
    <Sidebar>
      <SidebarHeader>
        <button
          type="button"
          data-settings-back="true"
          title={isRail ? t('hub.title') : undefined}
          onClick={() => onNavigate(returnSection, returnParams)}
          className="flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-md px-2 text-start text-[13px]/5 font-medium text-[var(--ui-fg-base)] transition-colors hover:bg-[var(--ui-bg-subtle-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
        >
          <ArrowLeft className="size-4 shrink-0 text-[var(--ui-fg-subtle)] rtl:rotate-180" />
          <span className={railFade(isRail)}>{t('hub.title')}</span>
        </button>
      </SidebarHeader>

      <SidebarBody>
        {groups.map((grp) => (
          <div key={grp.headingKey}>
            {!isRail && <SidebarHeading>{t(grp.headingKey)}</SidebarHeading>}
            <SidebarSection>
              {grp.items.map((item) => {
                const Icon = item.icon;
                const active = currentTab === item.id;

                return (
                  <SidebarItem
                    key={item.id}
                    isCurrent={active}
                    aria-current={active ? 'page' : undefined}
                    title={isRail ? t(item.labelKey) : undefined}
                    onClick={() => onNavigate('settings', { settingsTab: item.id })}
                  >
                    <Icon className={cn('size-4 shrink-0', active ? 'text-emerald-600 dark:text-emerald-400' : 'text-[var(--ui-fg-muted)]')} />
                    <span className={railFade(isRail)}>{t(item.labelKey)}</span>
                  </SidebarItem>
                );
              })}
            </SidebarSection>
          </div>
        ))}

        <div>
          {!isRail && <SidebarHeading>{t('hub.groups.accountingTax')}</SidebarHeading>}
          <SidebarSection>
            {SETTINGS_ACCOUNTING_LINKS.filter((link) => link.section !== 'warehouses' || !isDemo).map((link) => {
              const Icon = link.icon;

              return (
                <SidebarItem
                  key={link.section}
                  title={isRail ? t(link.labelKey) : undefined}
                  onMouseEnter={() => prefetchSection(link.section)}
                  onFocus={() => prefetchSection(link.section)}
                  onClick={() => onNavigate(link.section)}
                >
                  <Icon className="size-4 shrink-0 text-[var(--ui-fg-muted)]" />
                  <span className={railFade(isRail)}>{t(link.labelKey)}</span>
                </SidebarItem>
              );
            })}
          </SidebarSection>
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
