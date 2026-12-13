import { Languages, LogOut, Moon, PanelLeftClose, PanelLeftOpen, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SidebarFooter } from '../components/ui/sidebar';
import { useLocale } from './locale-context';
import { useTheme } from './theme-provider';

export interface DesktopSidebarFooterProps {
  userEmail?: string;
  canSignOut: boolean;
  isRail: boolean;
  onSignOut?: () => void;
  onToggleRail?: () => void;
}

interface RailToggleProps {
  isRail: boolean;
  onToggleRail?: () => void;
}

function RailToggle({ isRail, onToggleRail }: RailToggleProps) {
  const { t } = useTranslation('nav');
  const label = isRail ? t('shell.expandSidebar') : t('shell.collapseSidebar');

  if (!onToggleRail) {
    return null;
  }

  return (
    <button
      type="button"
      data-sidebar-rail-toggle="true"
      onClick={onToggleRail}
      aria-label={label}
      title={label}
      className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--ui-fg-muted)] transition-colors hover:bg-[var(--ui-bg-subtle-hover)] hover:text-[var(--ui-fg-base)]"
    >
      {isRail ? <PanelLeftOpen className="size-4 rtl:-scale-x-100" /> : <PanelLeftClose className="size-4 rtl:-scale-x-100" />}
    </button>
  );
}

export function DesktopSidebarFooter({ userEmail, canSignOut, isRail, onSignOut, onToggleRail }: DesktopSidebarFooterProps) {
  const { t } = useTranslation('nav');
  const { shortLabel, cycleLocale } = useLocale();
  const { isDark, toggleTheme } = useTheme();

  if (isRail) {
    return (
      <SidebarFooter className="px-4">
        <RailToggle isRail onToggleRail={onToggleRail} />
      </SidebarFooter>
    );
  }

  const initial = (userEmail?.trim().charAt(0) || 'U').toUpperCase();

  return (
    <SidebarFooter>
      {canSignOut && onSignOut && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-md px-1.5 py-1 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-[var(--ui-border-base)] bg-[var(--ui-bg-base)] text-[11px] font-medium text-[var(--ui-fg-subtle)]">
              {initial}
            </span>
            <span dir="ltr" className="truncate font-medium text-[var(--ui-fg-subtle)]">{userEmail}</span>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            aria-label={t('shell.signOut')}
            title={t('shell.signOut')}
            className="cursor-pointer rounded-md p-1 text-[var(--ui-fg-muted)] transition-colors hover:bg-[var(--ui-bg-subtle-hover)] hover:text-[var(--ui-fg-base)]"
          >
            <LogOut className="size-3.5" />
          </button>
        </div>
      )}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={cycleLocale}
          aria-label={t('shell.switchLanguage', { current: shortLabel })}
          className="flex h-7 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[var(--ui-bg-base)] px-2 text-xs font-medium text-[var(--ui-fg-subtle)] shadow-[var(--ui-shadow-btn-neutral)] transition-colors hover:bg-[var(--ui-bg-base-hover)] hover:text-[var(--ui-fg-base)] dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
        >
          <Languages className="size-3.5 shrink-0" />
          <span>{shortLabel}</span>
        </button>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={t('shell.toggleTheme')}
          className="flex h-7 w-20 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[var(--ui-bg-base)] px-2 text-xs font-medium text-[var(--ui-fg-subtle)] shadow-[var(--ui-shadow-btn-neutral)] transition-colors hover:bg-[var(--ui-bg-base-hover)] hover:text-[var(--ui-fg-base)] dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
        >
          {isDark ? <Sun className="size-3.5 shrink-0" /> : <Moon className="size-3.5 shrink-0" />}
          <span>{isDark ? t('shell.themeLight') : t('shell.themeDark')}</span>
        </button>
        <RailToggle isRail={false} onToggleRail={onToggleRail} />
      </div>
    </SidebarFooter>
  );
}
