import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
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

export function TopBar({ activeSection, modules, settingsTab, onNavigate }: TopBarProps) {
  const { t } = useTranslation(['nav', 'settings']);
  const [isQuickOpen, setIsQuickOpen] = useState(false);
  const meta = SECTION_LABELS[activeSection];
  const groupLabel = t(meta.groupKey);
  const settingsKey = activeSection === 'settings' ? settingsTabLabelKey(resolveSettingsTab(settingsTab, { isolatedDemo: false, canSeeRecurring: true })) : null;
  const titleLabel = settingsKey ? t(settingsKey, { ns: 'settings' }) : t(meta.titleKey);
  const crumbs = groupLabel === titleLabel ? [titleLabel] : [groupLabel, titleLabel];

  return (
    <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <nav aria-label={t('topBar.breadcrumb')} className="min-w-0">
        <ol className="flex min-w-0 items-center gap-x-1.5 text-sm text-ui-fg-muted">
          {crumbs.map((crumb, index) => {
            const isLast = index === crumbs.length - 1;

            return (
              <li key={crumb} className="flex min-w-0 items-center gap-x-1.5">
                {index > 0 && <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 rtl:rotate-180" />}
                <span aria-current={isLast ? 'page' : undefined} className={isLast ? 'truncate font-medium text-ui-fg-base' : 'truncate'}>
                  {crumb}
                </span>
              </li>
            );
          })}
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
