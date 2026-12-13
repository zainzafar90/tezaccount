import { Languages, Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { OrganizationSwitcher } from '../features/organizations/organization-switcher';
import { useLocale } from './locale-context';
import { useTheme } from './theme-provider';

export interface AppMobileHeaderProps {
  orgName: string;
  fiscalText: string | null;
  onSwitched: () => void;
}

const CHIP = 'inline-flex h-8 items-center justify-center gap-1 rounded-md bg-ui-button-neutral text-xs font-medium text-ui-fg-base shadow-buttons-neutral outline-none hover:bg-ui-button-neutral-hover focus-visible:shadow-borders-focus';

export function AppMobileHeader({ orgName, fiscalText, onSwitched }: AppMobileHeaderProps) {
  const { t } = useTranslation('nav');
  const { shortLabel, cycleLocale } = useLocale();
  const { isDark, toggleTheme } = useTheme();

  return (
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0 flex-1">
        <OrganizationSwitcher orgName={orgName} subtitle={fiscalText} compact onSwitched={onSwitched} />
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button type="button" onClick={cycleLocale} aria-label={t('shell.switchLanguage', { current: shortLabel })} className={`${CHIP} w-20 px-2`}>
          <Languages className="size-3.5 shrink-0" />
          <span>{shortLabel}</span>
        </button>
        <button type="button" onClick={toggleTheme} aria-label={t('shell.toggleTheme')} className={`${CHIP} size-8`}>
          {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </button>
      </div>
    </div>
  );
}
