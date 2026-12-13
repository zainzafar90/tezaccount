import { useState } from 'react';
import { ChevronRight, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { SmartModulesDto } from '../features/settings/smart-settings.api';
import { SECTION_LABELS, type AppSection, type NavigateFn } from './nav-items';
import { BranchPicker } from './branch-picker';
import { QuickCreateMenu } from './quick-create-menu';
import { SettingsMenu } from './settings-menu';

export interface TopBarProps {
  activeSection: AppSection;
  modules: SmartModulesDto;
  onNavigate: NavigateFn;
  onOpenCommandPalette: () => void;
}

export function TopBar({ activeSection, modules, onNavigate, onOpenCommandPalette }: TopBarProps) {
  const { t } = useTranslation('nav');
  const [openMenu, setOpenMenu] = useState<'none' | 'quick' | 'settings'>('none');
  const meta = SECTION_LABELS[activeSection];
  const groupLabel = t(meta.groupKey);
  const titleLabel = t(meta.titleKey);

  return (
    <div className="mb-4 flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-[var(--ui-border-base)] pb-3">
      <nav aria-label={t('topBar.breadcrumb')} className="flex items-center gap-1.5 text-[13px]/5 text-[var(--ui-fg-muted)]">
        {groupLabel !== titleLabel && (
          <>
            <span className="font-medium">{groupLabel}</span>
            <ChevronRight className="size-3.5 text-[var(--ui-fg-muted)] rtl:rotate-180" />
          </>
        )}
        <span className="font-medium text-[var(--ui-fg-base)]">{titleLabel}</span>
      </nav>

      <div className="flex flex-wrap items-center gap-2">
        <BranchPicker />

        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="hidden h-8 cursor-pointer items-center gap-2 rounded-md border border-[var(--ui-border-base)] bg-[var(--ui-bg-field)] px-2.5 text-xs text-[var(--ui-fg-muted)] transition-colors hover:bg-[var(--ui-bg-field-hover)] hover:text-[var(--ui-fg-base)] sm:inline-flex"
        >
          <Search className="size-3.5" />
          <span>{t('topBar.jump')}</span>
          <span className="inline-flex items-center gap-0.5">
            <kbd className="rounded bg-[var(--ui-bg-base)] px-1 py-0.5 font-mono-num text-[10px] shadow-[var(--ui-shadow-btn-neutral)]">
              ⌘
            </kbd>
            <kbd className="rounded bg-[var(--ui-bg-base)] px-1 py-0.5 font-mono-num text-[10px] shadow-[var(--ui-shadow-btn-neutral)]">
              K
            </kbd>
          </span>
        </button>

        <QuickCreateMenu
          isOpen={openMenu === 'quick'}
          modules={modules}
          onToggle={() => setOpenMenu((prev) => (prev === 'quick' ? 'none' : 'quick'))}
          onClose={() => setOpenMenu('none')}
          onNavigate={onNavigate}
        />

        <SettingsMenu
          workforce={modules.workforce}
          isOpen={openMenu === 'settings'}
          isSettingsActive={activeSection === 'settings' || activeSection === 'accounting-coa'}
          onToggle={() => setOpenMenu((prev) => (prev === 'settings' ? 'none' : 'settings'))}
          onClose={() => setOpenMenu('none')}
          onNavigate={onNavigate}
        />
      </div>
    </div>
  );
}
