import { useContext } from 'react';
import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { hasAnySessionPermission } from '../features/auth/auth.api';
import { useSessionQuery } from '../features/auth/auth.queries';
import { ArrowLeft, BookOpen, Building2, Columns3, History, Landmark, LockKeyhole, Plug, Scale, ShieldCheck, Sliders } from 'lucide-react';
import type { AppSection, NavigateFn } from './nav-items';
import { ActiveOrganization } from './review-mode';
import { cn } from '../components/ui/cn';
export type SettingsTabId = 'features' | 'business' | 'bank-accounts' | 'users-roles' | 'import-plan' | 'activity' | 'columns' | 'lock-dates';

type SettingsKey = ParseKeys<'settings'>;

interface SettingsNavItem {
  id: SettingsTabId;
  labelKey: SettingsKey;
  icon: typeof Building2;
}

const SETTINGS_GROUPS: Array<{ headingKey: SettingsKey; items: SettingsNavItem[] }> = [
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

const ACCOUNTING_LINKS: Array<{ section: AppSection; labelKey: SettingsKey; icon: typeof BookOpen }> = [
  { section: 'accounting', labelKey: 'hub.links.accounting', icon: BookOpen },
  { section: 'tax', labelKey: 'hub.links.tax', icon: Scale },
];

const DEMO_TABS = new Set<SettingsTabId>(['features', 'columns', 'business', 'bank-accounts']);
const DEMO_GROUPS = SETTINGS_GROUPS.map(group => ({
  ...group,
  items: group.items.filter(item => DEMO_TABS.has(item.id)),
})).filter(group => group.items.length > 0);

export function useSettingsTab(initialTab?: string) {
  const groups = useContext(ActiveOrganization)?.isolatedDemo ? DEMO_GROUPS : SETTINGS_GROUPS;
  const activeTab = groups.flatMap(group => group.items).find(item => item.id === initialTab)?.id ?? 'features';

  return { groups, activeTab };
}

interface SettingsSidebarProps {
  initialTab?: string;
  workforce: boolean;
  onNavigate: NavigateFn;
  onBack: () => void;
}

export function SettingsSidebar({ initialTab, workforce, onNavigate, onBack }: SettingsSidebarProps) {
  const { t } = useTranslation(['settings', 'nav']);
  const { groups, activeTab } = useSettingsTab(initialTab);
  const { data: session } = useSessionQuery();
  const demo = session?.organization?.isolatedDemo;
  const recurring = !demo && workforce && hasAnySessionPermission(session, ['missed_recurrence', 'recurring_templates']);

  return (
    <nav className="h-full space-y-4 overflow-y-auto p-3">
      <button type="button" onClick={onBack} className="flex w-full cursor-pointer items-center gap-3 border-b border-ui px-2 py-3 font-medium">
        <ArrowLeft className="size-4 rtl:rotate-180" /> {t('hub.title')}
      </button>
      {groups.map((grp) => (
        <div key={grp.headingKey} className="space-y-1">
          <p className="px-2.5 text-xs font-medium text-zinc-400 dark:text-zinc-500">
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
                className={cn(
                  'flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-start text-sm font-medium transition-colors',
                  active
                    ? 'bg-emerald-50 font-semibold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                    : 'text-zinc-700 hover:bg-zinc-950/5 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-white/5 dark:hover:text-white'
                )}
              >
                <Icon className="size-4 shrink-0" />
                <span className="truncate">{t(item.labelKey)}</span>
              </button>
            );
          })}
        </div>
      ))}

      <div className="space-y-1 border-t border-zinc-950/10 pt-3 dark:border-white/10">
        <p className="px-2.5 text-xs font-medium text-zinc-400 dark:text-zinc-500">
          {t('hub.groups.accountingTax')}
        </p>
        {ACCOUNTING_LINKS.map((link) => {
          const Icon = link.icon;

          return (
            <button
              key={link.section}
              type="button"
              onClick={() => onNavigate(link.section)}
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-start text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-950/5 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-white/5 dark:hover:text-white"
            >
              <Icon className="size-4 shrink-0 text-zinc-400" />
              <span className="truncate">{t(link.labelKey)}</span>
            </button>
          );
        })}
      </div>
      <div className="space-y-1 border-t border-ui pt-3">
        {SETTINGS_LINKS.filter(item => (item.section !== 'workforce-recurring' || recurring) && (item.section !== 'governance' || !demo))
          .map(item => (
            <button key={item.section} type="button" onClick={() => onNavigate(item.section)}
              className="block w-full cursor-pointer rounded-md px-2.5 py-2 text-start hover:bg-ui-hover">
              {t(item.labelKey)}
            </button>
          ))}
      </div>
    </nav>
  );
}

export const SETTINGS_LINKS = [
  { section: 'accounting-coa', labelKey: 'nav:settingsMenu.items.chartOfAccounts' },
  { section: 'workforce-recurring', labelKey: 'nav:settingsMenu.items.missed' },
  { section: 'warehouses', labelKey: 'nav:settingsMenu.items.warehouses' },
  { section: 'governance', labelKey: 'nav:settingsMenu.items.taskCenter' },
] as const;
