import type { ParseKeys } from 'i18next';
import type { AppSection, NavParams } from './nav-items';

export type SettingsTabId = 'features' | 'business' | 'bank-accounts' | 'users-roles' | 'import-plan' | 'activity' | 'columns' | 'lock-dates';

type SettingsKey = ParseKeys<'settings'>;
type NavLabelKey = ParseKeys<'nav'>;

export type SettingsNavLabel = { ns: 'settings'; key: SettingsKey } | { ns: 'nav'; key: NavLabelKey };

export interface SettingsNavLink {
  id: string;
  label: SettingsNavLabel;
  section: AppSection;
  params?: NavParams;
}

export interface SettingsNavGroup {
  id: 'general' | 'users-access' | 'operations' | 'accounting-tax';
  headingKey: SettingsKey;
  links: SettingsNavLink[];
}

export interface SettingsNavAccess {
  isolatedDemo: boolean;
  canSeeRecurring: boolean;
}

function tab(id: SettingsTabId, key: SettingsKey): SettingsNavLink {
  return { id, label: { ns: 'settings', key }, section: 'settings', params: { settingsTab: id } };
}

function link(section: AppSection, key: NavLabelKey): SettingsNavLink {
  return { id: section, label: { ns: 'nav', key }, section };
}

export const SETTINGS_NAV_GROUPS: SettingsNavGroup[] = [
  {
    id: 'general',
    headingKey: 'hub.groups.general',
    links: [
      tab('features', 'hub.tabs.features'),
      tab('business', 'hub.tabs.business'),
      tab('bank-accounts', 'hub.tabs.bankAccounts'),
      tab('columns', 'hub.tabs.columns'),
      tab('import-plan', 'hub.tabs.importPlan'),
    ],
  },
  {
    id: 'users-access',
    headingKey: 'hub.groups.usersAccess',
    links: [tab('users-roles', 'hub.tabs.usersRoles'), tab('lock-dates', 'hub.tabs.lockDates'), tab('activity', 'hub.tabs.activity')],
  },
  {
    id: 'operations',
    headingKey: 'hub.groups.operations',
    links: [
      link('warehouses', 'settingsMenu.items.warehouses'),
      link('governance', 'settingsMenu.items.taskCenter'),
      link('workforce-recurring', 'settingsMenu.items.missed'),
    ],
  },
  {
    id: 'accounting-tax',
    headingKey: 'hub.groups.accountingTax',
    links: [
      link('accounting-coa', 'settingsMenu.items.chartOfAccounts'),
      link('accounting', 'settingsMenu.items.journalsLedger'),
      link('tax', 'settingsMenu.items.taxesYearEnd'),
    ],
  },
];

const DEMO_TABS = new Set<string>(['features', 'columns', 'business', 'bank-accounts']);
const DEMO_HIDDEN_SECTIONS = new Set<AppSection>(['governance', 'workforce-recurring']);

export const SETTINGS_SECTIONS = new Set<AppSection>(['settings', 'governance']);

export function isSettingsSection(section: AppSection): boolean {
  return SETTINGS_SECTIONS.has(section);
}

function isLinkVisible(item: SettingsNavLink, access: SettingsNavAccess): boolean {
  if (item.section === 'workforce-recurring' && !access.canSeeRecurring) {
    return false;
  }

  if (!access.isolatedDemo) {
    return true;
  }

  if (item.section === 'settings') {
    return DEMO_TABS.has(item.id);
  }

  return !DEMO_HIDDEN_SECTIONS.has(item.section);
}

export function visibleSettingsGroups(access: SettingsNavAccess): SettingsNavGroup[] {
  return SETTINGS_NAV_GROUPS.map((group) => ({ ...group, links: group.links.filter((item) => isLinkVisible(item, access)) })).filter(
    (group) => group.links.length > 0
  );
}

export function visibleSettingsTabs(access: SettingsNavAccess): SettingsTabId[] {
  return visibleSettingsGroups(access).flatMap((group) =>
    group.links.filter((item) => item.section === 'settings').map((item) => item.id as SettingsTabId)
  );
}

export function resolveSettingsTab(raw: string | undefined, access: SettingsNavAccess): SettingsTabId {
  const tabs = visibleSettingsTabs(access);

  return tabs.find((id) => id === raw) ?? 'features';
}

export function isSettingsLinkCurrent(item: SettingsNavLink, section: AppSection, activeTab: SettingsTabId): boolean {
  if (item.section !== section) {
    return false;
  }

  return section !== 'settings' || item.id === activeTab;
}

export function settingsTabLabelKey(tab: SettingsTabId): SettingsKey {
  const match = SETTINGS_NAV_GROUPS.flatMap((group) => group.links).find((item) => item.section === 'settings' && item.id === tab);

  return match?.label.ns === 'settings' ? match.label.key : 'hub.tabs.features';
}
