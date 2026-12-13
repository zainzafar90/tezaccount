import { useContext } from 'react';
import { useTranslation } from 'react-i18next';
import type { NavigateFn } from '../../app/nav-items';
import { ActiveOrganization } from '../../app/review-mode';
import { cn } from '../../components/ui/cn';
import { Heading } from '../../components/ui/section-header';
import { PlatformPage } from '../platform/platform-page';
import { RegisterColumnsPanel } from '../views/register-columns-panel';
import { MemberLocksPanel } from './member-locks-panel';
import { SettingsActivityPanel } from './settings-activity-panel';
import { SettingsBankAccountsPanel } from './settings-bank-accounts-panel';
import { SettingsBusinessPanel } from './settings-business-panel';
import { SettingsFeaturesPanel } from './settings-features-panel';
import {
  DEMO_SETTINGS_GROUPS,
  resolveSettingsTab,
  SETTINGS_ACCOUNTING_LINKS,
  SETTINGS_GROUPS,
  type SettingsTabId,
} from './settings-nav';
import { SettingsUsersRolesPanel } from './settings-users-roles-panel';

export type { SettingsTabId };

export interface SettingsHubPageProps {
  initialTab?: string;
  onNavigate: NavigateFn;
}

export function SettingsHubPage({ initialTab, onNavigate }: SettingsHubPageProps) {
  const { t } = useTranslation('settings');
  const isDemo = Boolean(useContext(ActiveOrganization)?.isolatedDemo);
  const groups = isDemo ? DEMO_SETTINGS_GROUPS : SETTINGS_GROUPS;
  const activeTab = resolveSettingsTab(groups, initialTab);
  const activeMeta = groups.flatMap((grp) => grp.items).find((item) => item.id === activeTab);

  return (
    <div className="space-y-4">
      <div className="border-b border-[var(--ui-border-base)] pb-3">
        <Heading>{activeMeta ? t(activeMeta.labelKey) : t('hub.title')}</Heading>
      </div>

      <aside className="lg:hidden">
        <nav className="ui-card space-y-3 p-3">
          {groups.map((grp) => (
            <div key={grp.headingKey} className="space-y-0.5">
              <p className="px-2 pb-1 text-[11px]/4 font-medium tracking-wide text-[var(--ui-fg-muted)]">
                {t(grp.headingKey)}
              </p>
              {grp.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;

                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => onNavigate('settings', { settingsTab: item.id })}
                    className={cn('flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-start text-[13px]/5 font-medium transition-colors',
                      active
                        ? 'bg-[var(--ui-bg-subtle)] text-[var(--ui-fg-base)] shadow-[var(--ui-elevation-card-rest)]'
                        : 'text-[var(--ui-fg-subtle)] hover:bg-[var(--ui-bg-base-hover)] hover:text-[var(--ui-fg-base)]'
                    )}
                  >
                    <Icon className={cn('size-4 shrink-0', active ? 'text-emerald-600 dark:text-emerald-400' : 'text-[var(--ui-fg-muted)]')} />
                    <span className="truncate">{t(item.labelKey)}</span>
                  </button>
                );
              })}
            </div>
          ))}

          <div className="space-y-0.5 border-t border-[var(--ui-border-base)] pt-2.5">
            <p className="px-2 pb-1 text-[11px]/4 font-medium tracking-wide text-[var(--ui-fg-muted)]">
              {t('hub.groups.accountingTax')}
            </p>
            {SETTINGS_ACCOUNTING_LINKS.filter((link) => link.section !== 'warehouses' || !isDemo).map((link) => {
              const Icon = link.icon;

              return (
                <button
                  key={link.section}
                  type="button"
                  onClick={() => onNavigate(link.section)}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-start text-[13px]/5 font-medium text-[var(--ui-fg-subtle)] transition-colors hover:bg-[var(--ui-bg-base-hover)] hover:text-[var(--ui-fg-base)]"
                >
                  <Icon className="size-4 shrink-0 text-[var(--ui-fg-muted)]" />
                  <span className="truncate">{t(link.labelKey)}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </aside>

      <div className="min-w-0">
        {activeTab === 'features' && <SettingsFeaturesPanel />}
        {activeTab === 'columns' && <RegisterColumnsPanel />}
        {activeTab === 'business' && <SettingsBusinessPanel />}
        {activeTab === 'bank-accounts' && <SettingsBankAccountsPanel onNavigate={onNavigate} />}
        {activeTab === 'users-roles' && <SettingsUsersRolesPanel />}
        {activeTab === 'import-plan' && <PlatformPage />}
        {activeTab === 'lock-dates' && <MemberLocksPanel />}
        {activeTab === 'activity' && <SettingsActivityPanel />}
      </div>
    </div>
  );
}
