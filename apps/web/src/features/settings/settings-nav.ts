import type { ParseKeys } from 'i18next';
import { BookOpen, Building2, Columns3, History, Landmark, LockKeyhole, Plug, Scale, ShieldCheck, Sliders, Warehouse } from 'lucide-react';
import type { AppSection } from '../../app/nav-items';

export type SettingsTabId = 'features' | 'business' | 'bank-accounts' | 'users-roles' | 'import-plan' | 'activity' | 'columns' | 'lock-dates';

export type SettingsKey = ParseKeys<'settings'>;

export interface SettingsNavItem {
  id: SettingsTabId;
  labelKey: SettingsKey;
  icon: typeof Building2;
}

export interface SettingsNavGroup {
  headingKey: SettingsKey;
  items: SettingsNavItem[];
}

export const SETTINGS_GROUPS: SettingsNavGroup[] = [
  {
    headingKey: 'hub.groups.general',
    items: [
      { id: 'features', labelKey: 'hub.tabs.features', icon: Sliders },
      { id: 'columns', labelKey: 'hub.tabs.columns', icon: Columns3 },
      { id: 'business', labelKey: 'hub.tabs.business', icon: Building2 },
      { id: 'bank-accounts', labelKey: 'hub.tabs.bankAccounts', icon: Landmark },
      { id: 'import-plan', labelKey: 'hub.tabs.importPlan', icon: Plug },
    ],
  },
  {
    headingKey: 'hub.groups.usersAccess',
    items: [
      { id: 'users-roles', labelKey: 'hub.tabs.usersRoles', icon: ShieldCheck },
      { id: 'lock-dates', labelKey: 'hub.tabs.lockDates', icon: LockKeyhole },
      { id: 'activity', labelKey: 'hub.tabs.activity', icon: History },
    ],
  },
];

export const SETTINGS_ACCOUNTING_LINKS: Array<{ section: AppSection; labelKey: SettingsKey; icon: typeof BookOpen }> = [
  { section: 'accounting', labelKey: 'hub.links.accounting', icon: BookOpen },
  { section: 'tax', labelKey: 'hub.links.tax', icon: Scale },
  { section: 'warehouses', labelKey: 'hub.links.warehouses', icon: Warehouse },
];

const DEMO_TABS = new Set<SettingsTabId>(['features', 'columns', 'business', 'bank-accounts']);

export const DEMO_SETTINGS_GROUPS: SettingsNavGroup[] = SETTINGS_GROUPS.map((group) => ({
  ...group,
  items: group.items.filter((item) => DEMO_TABS.has(item.id)),
})).filter((group) => group.items.length > 0);

export function resolveSettingsTab(groups: SettingsNavGroup[], rawTab?: string): SettingsTabId {
  return groups.flatMap((group) => group.items).find((item) => item.id === rawTab)?.id ?? 'features';
}
