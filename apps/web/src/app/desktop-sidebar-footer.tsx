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
      className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-ui-fg-muted outline-none hover:bg-ui-bg-subtle-hover hover:text-ui-fg-base focus-visible:shadow-borders-focus"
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
      <SidebarFooter className="items-center px-2">
        <RailToggle isRail onToggleRail={onToggleRail} />
      </SidebarFooter>
    );
  }

  return (
    <SidebarFooter>
      {canSignOut && onSignOut && (
        <div className="mb-2 flex h-8 items-center justify-between gap-2 rounded-md px-2 text-sm">
          <span dir="ltr" className="truncate font-medium text-ui-fg-subtle">{userEmail}</span>
          <button
            type="button"
            onClick={onSignOut}
            aria-label={t('shell.signOut')}
            className="cursor-pointer rounded-md p-1 text-ui-fg-muted outline-none hover:bg-ui-bg-subtle-hover hover:text-ui-fg-base focus-visible:shadow-borders-focus"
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
          className="flex h-7 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md bg-ui-button-neutral px-2 text-xs font-medium text-ui-fg-base shadow-buttons-neutral outline-none hover:bg-ui-button-neutral-hover focus-visible:shadow-borders-focus"
        >
          <Languages className="size-3.5 shrink-0" />
          <span>{shortLabel}</span>
        </button>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={t('shell.toggleTheme')}
          className="flex h-7 w-[4.5rem] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md bg-ui-button-neutral px-2 text-xs font-medium text-ui-fg-base shadow-buttons-neutral outline-none hover:bg-ui-button-neutral-hover focus-visible:shadow-borders-focus"
        >
          {isDark ? <Sun className="size-3.5 shrink-0" /> : <Moon className="size-3.5 shrink-0" />}
          <span>{isDark ? t('shell.themeLight') : t('shell.themeDark')}</span>
        </button>
        <RailToggle isRail={false} onToggleRail={onToggleRail} />
      </div>
    </SidebarFooter>
  );
}
