import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { SmartModulesDto } from '../features/settings/smart-settings.api';
import { SECTION_LABELS, type AppSection, type NavigateFn } from './nav-items';
import { BranchPicker } from './branch-picker';
import { QuickCreateMenu } from './quick-create-menu';
import { resolveSettingsTab, settingsTabLabelKey } from './settings-nav';

export interface TopBarProps {
  activeSection: AppSection;
  modules: SmartModulesDto;
  settingsTab?: string;
  onNavigate: NavigateFn;
}

function SettingsTabCrumb({ labelKey }: { labelKey: ParseKeys<'settings'> }) {
  const { t } = useTranslation('settings');

  return <>{t(labelKey)}</>;
}

export function TopBar({ activeSection, modules, settingsTab, onNavigate }: TopBarProps) {
  const { t } = useTranslation('nav');
  const [isQuickOpen, setIsQuickOpen] = useState(false);
  const meta = SECTION_LABELS[activeSection];
  const groupLabel = t(meta.groupKey);
  const settingsKey = activeSection === 'settings'
    ? settingsTabLabelKey(resolveSettingsTab(settingsTab, { isolatedDemo: false, canSeeRecurring: true }))
    : null;
  const titleLabel = t(meta.titleKey);
  const showGroup = settingsKey !== null || groupLabel !== titleLabel;

  return (
    <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <nav aria-label={t('topBar.breadcrumb')} className="min-w-0">
        <ol className="flex min-w-0 items-center gap-x-1.5 text-sm text-ui-fg-muted">
          {showGroup && (
            <li className="flex min-w-0 items-center gap-x-1.5">
              <span className="truncate">{groupLabel}</span>
            </li>
          )}
          <li className="flex min-w-0 items-center gap-x-1.5">
            {showGroup && <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 rtl:rotate-180" />}
            <span aria-current="page" className="truncate font-medium text-ui-fg-base">
              {settingsKey ? <SettingsTabCrumb labelKey={settingsKey} /> : titleLabel}
            </span>
          </li>
        </ol>
      </nav>

      <div className="flex flex-wrap items-center gap-2">
        <BranchPicker />
        <QuickCreateMenu
          isOpen={isQuickOpen}
          modules={modules}
          onToggle={() => setIsQuickOpen((prev) => !prev)}
          onClose={() => setIsQuickOpen(false)}
          onNavigate={onNavigate}
        />
      </div>
    </div>
  );
}
