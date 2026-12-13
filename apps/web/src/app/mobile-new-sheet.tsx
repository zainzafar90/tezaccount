import { Dialog, DialogBackdrop, DialogPanel } from '@headlessui/react';
import { useTranslation } from 'react-i18next';
import { useSessionQuery } from '../features/auth/auth.queries';
import type { SmartModulesDto } from '../features/settings/smart-settings.api';
import { getQuickCreateColumns, type NavigateFn } from './nav-items';

export interface MobileNewSheetProps {
  isOpen: boolean;
  modules: SmartModulesDto;
  onClose: () => void;
  onNavigate: NavigateFn;
}

export function MobileNewSheet({ isOpen, modules, onClose, onNavigate }: MobileNewSheetProps) {
  const { t } = useTranslation('nav');
  const { data: session } = useSessionQuery();

  if (!isOpen) {
    return null;
  }

  return (
    <Dialog open={isOpen} onClose={onClose} aria-label={t('quickCreate.ariaLabel')} className="fixed inset-0 z-40 lg:hidden">
      <DialogBackdrop className="absolute inset-0 bg-zinc-950/40" />
      <DialogPanel
        className="absolute inset-x-0 bottom-0 max-h-[75vh] space-y-4 overflow-y-auto rounded-t-lg bg-ui-base p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] shadow-flyout"
      >
        {getQuickCreateColumns(modules, session).map((col, groupIndex) => (
          <section key={col.headingKey}>
            <h2 className="mb-1.5 text-[11px] font-semibold uppercase text-zinc-500">{t(col.headingKey)}</h2>
            <div className="grid grid-cols-2 gap-1.5">
              {col.items.map((item, itemIndex) => (
                <button
                  key={item.labelKey}
                  data-autofocus={groupIndex === 0 && itemIndex === 0 || undefined}
                  type="button"
                  onClick={() => {
                    onNavigate(item.section, item.params);
                    onClose();
                  }}
                  className="min-h-11 rounded-lg border border-zinc-950/10 px-3 py-2 text-start text-sm font-medium text-zinc-900 dark:border-white/10 dark:text-zinc-100"
                >
                  {t(item.labelKey)}
                </button>
              ))}
            </div>
          </section>
        ))}
      </DialogPanel>
    </Dialog>
  );
}
