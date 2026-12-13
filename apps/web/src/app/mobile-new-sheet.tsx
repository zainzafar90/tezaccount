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
    <div role="dialog" aria-modal="true" aria-label={t('quickCreate.ariaLabel')} className="fixed inset-0 z-40 lg:hidden" onClick={onClose}>
      <div className="absolute inset-0 bg-ui-bg-overlay" />
      <div
        className="absolute inset-x-0 bottom-0 max-h-[75vh] space-y-4 overflow-y-auto rounded-t-2xl bg-ui-bg-base p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]"
        onClick={(e) => e.stopPropagation()}
      >
        {getQuickCreateColumns(modules, session).map((col) => (
          <section key={col.headingKey}>
            <h2 className="mb-1.5 text-[11px] font-semibold uppercase text-ui-fg-muted">{t(col.headingKey)}</h2>
            <div className="grid grid-cols-2 gap-1.5">
              {col.items.map((item) => (
                <button
                  key={item.labelKey}
                  type="button"
                  onClick={() => {
                    onNavigate(item.section, item.params);
                    onClose();
                  }}
                  className="min-h-11 rounded-lg border border-ui-border-base px-3 py-2 text-start text-sm font-medium text-ui-fg-base"
                >
                  {t(item.labelKey)}
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
