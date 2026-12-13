import type { NavigateFn } from '../../app/nav-items';
import { useSettingsTab } from '../../app/settings-menu';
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

export function SettingsHubPage({ initialTab, onNavigate }: SettingsHubPageProps) {
  const { activeTab } = useSettingsTab(initialTab);

  return (
    <div className="ui-card min-w-0 p-4 sm:p-6">
      {activeTab === 'features' && <SettingsFeaturesPanel />}
      {activeTab === 'columns' && <RegisterColumnsPanel />}
      {activeTab === 'business' && <SettingsBusinessPanel />}
      {activeTab === 'bank-accounts' && <SettingsBankAccountsPanel onNavigate={onNavigate} />}
      {activeTab === 'users-roles' && <SettingsUsersRolesPanel />}
      {activeTab === 'import-plan' && <PlatformPage />}
      {activeTab === 'lock-dates' && <MemberLocksPanel />}
      {activeTab === 'activity' && <SettingsActivityPanel />}
    </div>
  );
}
