import { useState } from 'react';
import { Command } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { SmartModulesDto } from '../features/settings/smart-settings.api';
import { SECTION_LABELS, type AppSection, type NavigateFn } from './nav-items';
import { BranchPicker } from './branch-picker';
import { QuickCreateMenu } from './quick-create-menu';

export interface TopBarProps {
  activeSection: AppSection;
  modules: SmartModulesDto;
  onNavigate: NavigateFn;
  onOpenCommandPalette: () => void;
}

export function TopBar({ activeSection, modules, onNavigate, onOpenCommandPalette }: TopBarProps) {
  const { t } = useTranslation('nav');
  const [openMenu, setOpenMenu] = useState<'none' | 'quick'>('none');
  const meta = SECTION_LABELS[activeSection];
  const groupLabel = t(meta.groupKey);
  const titleLabel = t(meta.titleKey);

  return (
    <div className="-mx-3 mb-3 flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-3 border-b border-ui px-4 py-2">
      <nav aria-label={t('topBar.breadcrumb')} className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
        {groupLabel !== titleLabel && (
          <>
            <span className="font-medium">{groupLabel}</span>
            <span>/</span>
          </>
        )}
        <span className="font-semibold text-zinc-950 dark:text-white">{titleLabel}</span>
      </nav>

      <div className="flex flex-wrap items-center gap-2">
        <BranchPicker />

        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg border border-zinc-950/10 bg-zinc-50 px-2.5 text-xs text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 sm:inline-flex dark:border-white/10 dark:bg-white/5 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <Command className="size-3.5" />
          <span className="max-sm:sr-only">{t('topBar.jump')}</span>
          <span className="hidden items-center gap-0.5 sm:inline-flex">
            <kbd className="rounded bg-white px-1 py-0.5 font-mono-num text-[10px] ring-1 ring-zinc-950/10 dark:bg-zinc-800 dark:ring-white/10">
              ⌘
            </kbd>
            <kbd className="rounded bg-white px-1 py-0.5 font-mono-num text-[10px] ring-1 ring-zinc-950/10 dark:bg-zinc-800 dark:ring-white/10">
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
      </div>
    </div>
  );
}
