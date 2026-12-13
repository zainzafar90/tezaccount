import { useEffect, useRef } from 'react';
import { Plus } from 'lucide-react';
import type { SmartModulesDto } from '../features/settings/smart-settings.api';
import { useSessionQuery } from '../features/auth/auth.queries';
import { useTranslation } from 'react-i18next';
import { getQuickCreateColumns, type NavigateFn } from './nav-items';
import { buttonClasses } from '../components/ui/button';
import { prefetchSection } from './section-loaders';

export interface QuickCreateMenuProps {
  isOpen: boolean;
  modules: SmartModulesDto;
  onToggle: () => void;
  onClose: () => void;
  onNavigate: NavigateFn;
}

export function QuickCreateMenu({ isOpen, modules, onToggle, onClose, onNavigate }: QuickCreateMenuProps) {
  const { t } = useTranslation('nav');
  const { data: session } = useSessionQuery();
  const wrapRef = useRef<HTMLDivElement>(null);
  const columns = getQuickCreateColumns(modules, session);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function handleClick(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        onClose();
      }
    }

    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }

    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);

    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOpen, onClose]);

  if (columns.length === 0) {
    return null;
  }

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-label={t('quickCreate.ariaLabel')}
        className={buttonClasses('primary', 'sm')}
      >
        <Plus className="size-4" />
        <span>{t('quickCreate.trigger')}</span>
      </button>

      {isOpen && (
        <div
          role="menu"
          className="absolute end-0 top-10 z-40 w-[min(92vw,38rem)] rounded-lg bg-ui-bg-base p-3 shadow-elevation-flyout"
        >
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {columns.map((col) => (
              <div key={col.headingKey} className="flex flex-col gap-y-0.5">
                <p className="px-2 py-1 text-xs font-medium text-ui-fg-muted">
                  {t(col.headingKey)}
                </p>
                {col.items.map((item) => (
                  <button
                    key={item.labelKey}
                    type="button"
                    role="menuitem"
                    onMouseEnter={() => prefetchSection(item.section)}
                    onFocus={() => prefetchSection(item.section)}
                    onClick={() => {
                      onNavigate(item.section, item.params);
                      onClose();
                    }}
                    className="block w-full cursor-pointer rounded-md px-2 py-1.5 text-start text-sm text-ui-fg-base outline-none hover:bg-ui-bg-base-hover focus-visible:bg-ui-bg-base-hover"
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
