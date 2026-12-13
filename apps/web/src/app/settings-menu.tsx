import { useEffect, useRef } from 'react';
import { Settings } from 'lucide-react';
import { cn } from '../components/ui/cn';
import { useTranslation } from 'react-i18next';
import { hasAnySessionPermission } from '../features/auth/auth.api';
import { useSessionQuery } from '../features/auth/auth.queries';
import type { AppSection, NavigateFn, NavKey, NavParams } from './nav-items';
import { prefetchSection } from './section-loaders';

interface SettingsMenuItem {
  labelKey: NavKey;
  section: AppSection;
  params?: NavParams;
}

interface SettingsMenuColumn {
  headingKey: NavKey;
  items: SettingsMenuItem[];
}

export const SETTINGS_COLUMNS: SettingsMenuColumn[] = [
  {
    headingKey: 'settingsMenu.headings.chartOfAccounts',
    items: [
      { labelKey: 'settingsMenu.items.journalsLedger', section: 'accounting' },
      { labelKey: 'settingsMenu.items.chartOfAccounts', section: 'accounting-coa' },
      { labelKey: 'settingsMenu.items.bankCashAccounts', section: 'settings', params: { settingsTab: 'bank-accounts' } },
      { labelKey: 'settingsMenu.items.taxesYearEnd', section: 'tax' },
    ],
  },
  {
    headingKey: 'settingsMenu.headings.usersRoles',
    items: [
      { labelKey: 'settingsMenu.items.usersManagement', section: 'settings', params: { settingsTab: 'users-roles' } },
      { labelKey: 'settingsMenu.items.rolesPermissions', section: 'settings', params: { settingsTab: 'users-roles' } },
      { labelKey: 'settingsMenu.items.lockDates', section: 'settings', params: { settingsTab: 'lock-dates' } },
      { labelKey: 'settingsMenu.items.missed', section: 'workforce-recurring' },
      { labelKey: 'settingsMenu.items.activity', section: 'settings', params: { settingsTab: 'activity' } },
    ],
  },
  {
    headingKey: 'settingsMenu.headings.settings',
    items: [
      { labelKey: 'settingsMenu.items.columns', section: 'settings', params: { settingsTab: 'columns' } },
      { labelKey: 'settingsMenu.items.smartSettings', section: 'settings', params: { settingsTab: 'features' } },
      { labelKey: 'settingsMenu.items.businessInfo', section: 'settings', params: { settingsTab: 'business' } },
      { labelKey: 'settingsMenu.items.importPlan', section: 'settings', params: { settingsTab: 'import-plan' } },
      { labelKey: 'settingsMenu.items.warehouses', section: 'warehouses' },
      { labelKey: 'settingsMenu.items.taskCenter', section: 'governance' },
    ],
  },
];

export interface SettingsMenuProps {
  workforce: boolean;
  isOpen: boolean;
  isSettingsActive: boolean;
  onToggle: () => void;
  onClose: () => void;
  onNavigate: NavigateFn;
}

export function SettingsMenu({ workforce, isOpen, isSettingsActive, onToggle, onClose, onNavigate }: SettingsMenuProps) {
  const { t } = useTranslation('nav');
  const { data: session } = useSessionQuery();
  const demo = session?.organization?.isolatedDemo;
  const recurring = !demo && workforce && hasAnySessionPermission(session, ['missed_recurrence', 'recurring_templates']);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function onDocClick(event: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        onClose();
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }

    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={onToggle}
        onMouseEnter={() => prefetchSection('settings')}
        onFocus={() => prefetchSection('settings')}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        aria-label={t('settingsMenu.ariaLabel')}
        title={t('settingsMenu.title')}
        className={cn(
          'inline-flex size-8 cursor-pointer items-center justify-center rounded-md transition-colors',
          isSettingsActive || isOpen
            ? 'bg-emerald-600 text-white shadow-[var(--ui-shadow-btn-primary)]'
            : 'bg-[var(--ui-bg-base)] text-[var(--ui-fg-subtle)] shadow-[var(--ui-shadow-btn-neutral)] hover:bg-[var(--ui-bg-base-hover)] hover:text-[var(--ui-fg-base)] dark:bg-white/[0.04] dark:hover:bg-white/[0.08]'
        )}
      >
        <Settings className="size-4" />
      </button>

      {isOpen && (
        <div
          role="menu"
          className="absolute end-0 top-10 z-40 max-h-[70dvh] w-[min(92vw,34rem)] overflow-y-auto rounded-lg bg-[var(--ui-bg-base)] p-3.5 shadow-[var(--ui-elevation-flyout)]"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {SETTINGS_COLUMNS.map((col) => (
              <div key={col.headingKey} className="space-y-0.5">
                <p className="px-2 pb-1 text-[11px]/4 font-medium tracking-wide text-[var(--ui-fg-muted)]">
                  {t(col.headingKey)}
                </p>
                {col.items.filter(item =>
                  (item.section !== 'workforce-recurring' || recurring) && (item.section !== 'governance' || !demo)
                ).map((item) => (
                  <button
                    key={`${col.headingKey}-${item.labelKey}`}
                    type="button"
                    role="menuitem"
                    onMouseEnter={() => prefetchSection(item.section)}
                    onFocus={() => prefetchSection(item.section)}
                    onClick={() => {
                      onNavigate(item.section, item.params);
                      onClose();
                    }}
                    className="block w-full cursor-pointer rounded-md px-2 py-1.5 text-start text-[13px]/5 font-medium text-[var(--ui-fg-subtle)] transition-colors hover:bg-[var(--ui-bg-base-hover)] hover:text-[var(--ui-fg-base)]"
                  >
                    {t(item.labelKey)}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
