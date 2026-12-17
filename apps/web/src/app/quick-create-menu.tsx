import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent } from 'react';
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
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const columns = getQuickCreateColumns(modules, session);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();

    function handleClick(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        onClose();
      }
    }

    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
        triggerRef.current?.focus();
      }
    }

    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);

    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOpen, onClose]);

  function handleMenuKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
      return;
    }

    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);

    if (items.length === 0) {
      return;
    }

    e.preventDefault();
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    let next = 0;

    if (e.key === 'ArrowDown') {
      next = current < 0 ? 0 : (current + 1) % items.length;
    } else if (e.key === 'ArrowUp') {
      next = current <= 0 ? items.length - 1 : current - 1;
    } else if (e.key === 'End') {
      next = items.length - 1;
    }

    items[next]?.focus();
  }

  if (columns.length === 0) {
    return null;
  }

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={onToggle}
        onKeyDown={(e) => {
          if (!isOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            onToggle();
          }
        }}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        aria-label={t('quickCreate.ariaLabel')}
        className={buttonClasses('primary', 'sm')}
      >
        <Plus className="size-4" />
        <span>{t('quickCreate.trigger')}</span>
      </button>

      {isOpen && (
        <div
          ref={menuRef}
          role="menu"
          onKeyDown={handleMenuKeyDown}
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
                    className="block w-full cursor-pointer rounded-md px-2 py-1.5 text-start text-sm text-ui-fg-base outline-none hover:bg-ui-tag-neutral-bg focus-visible:bg-ui-tag-neutral-bg"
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
