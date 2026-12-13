import { useContext } from 'react';
import { useTranslation } from 'react-i18next';
import type { NavigateFn } from '../../app/nav-items';
import { ActiveOrganization } from '../../app/review-mode';
import { SETTINGS_NAV_GROUPS, resolveSettingsTab, visibleSettingsTabs, type SettingsTabId } from '../../app/settings-nav';
import { Select } from '../../components/ui/select';
import { PlatformPage } from '../platform/platform-page';
import { RegisterColumnsPanel } from '../views/register-columns-panel';
import { MemberLocksPanel } from './member-locks-panel';
import { SettingsActivityPanel } from './settings-activity-panel';
import { SettingsBankAccountsPanel } from './settings-bank-accounts-panel';
import { SettingsBusinessPanel } from './settings-business-panel';
import { SettingsFeaturesPanel } from './settings-features-panel';
import { SettingsUsersRolesPanel } from './settings-users-roles-panel';

export interface SettingsHubPageProps {
  initialTab?: string;
  onNavigate: NavigateFn;
}

const TAB_LABELS = new Map(
  SETTINGS_NAV_GROUPS.flatMap((group) => group.links).flatMap((item) => (item.label.ns === 'settings' ? [[item.id, item.label.key] as const] : []))
);

function SettingsPanel({ tab, onNavigate }: { tab: SettingsTabId; onNavigate: NavigateFn }) {
  switch (tab) {
    case 'columns':
      return <RegisterColumnsPanel />;
    case 'business':
      return <SettingsBusinessPanel />;
    case 'bank-accounts':
      return <SettingsBankAccountsPanel onNavigate={onNavigate} />;
    case 'users-roles':
      return <SettingsUsersRolesPanel />;
    case 'import-plan':
      return <PlatformPage />;
    case 'lock-dates':
      return <MemberLocksPanel />;
    case 'activity':
      return <SettingsActivityPanel />;
    default:
      return <SettingsFeaturesPanel />;
  }
}

export function SettingsHubPage({ initialTab, onNavigate }: SettingsHubPageProps) {
  const { t } = useTranslation('settings');
  const isolatedDemo = Boolean(useContext(ActiveOrganization)?.isolatedDemo);
  const access = { isolatedDemo, canSeeRecurring: false };
  const activeTab = resolveSettingsTab(initialTab, access);
  const tabOptions = visibleSettingsTabs(access).map((id) => {
    const key = TAB_LABELS.get(id);

    return { value: id, label: key ? t(key) : id };
  });

  return (
    <div className="flex flex-col gap-y-2">
      <div className="lg:hidden">
        <Select
          ariaLabel={t('hub.title')}
          value={activeTab}
          options={tabOptions}
          onChange={(next) => onNavigate('settings', { settingsTab: next })}
        />
      </div>
      <SettingsPanel tab={activeTab} onNavigate={onNavigate} />
    </div>
  );
}
