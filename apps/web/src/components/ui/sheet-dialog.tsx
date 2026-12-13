import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from './cn';

export interface SheetDialogProps {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  size?: 'md' | 'lg' | 'xl' | '2xl' | 'full';
  layout?: 'scroll' | 'fill' | 'page';
  onClose: () => void;
  children: ReactNode;
}

const SIZE_CLASSES = {
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-4xl',
  '2xl': 'sm:max-w-5xl',
  full: 'sm:max-w-6xl',
};

export function SheetDialog({
  isOpen,
  title,
  subtitle,
  size = 'lg',
  layout = 'scroll',
  onClose,
  children,
}: SheetDialogProps) {
  const { t } = useTranslation('ui');

  return (
    <Dialog open={isOpen} onClose={onClose} className="relative z-50">
      <DialogBackdrop
        transition
        className="fixed inset-0 bg-ui-bg-overlay transition-opacity duration-200 ease-out data-closed:opacity-0"
      />

      <div className="fixed inset-0 z-10 overflow-hidden">
        <div className="flex h-full items-end justify-center p-0 sm:items-center sm:p-4">
          <DialogPanel
            transition={layout !== 'page'}
            className={cn(
              'flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-xl bg-ui-bg-base shadow-elevation-modal transition-[transform,opacity] duration-200 [transition-timing-function:var(--ease-drawer)] data-closed:translate-y-full data-closed:opacity-0 sm:max-h-[90dvh] sm:rounded-lg sm:data-closed:translate-y-0 sm:data-closed:scale-95',
              layout === 'page' && 'h-[92dvh]',
              SIZE_CLASSES[size]
            )}
          >
            <div className="shrink-0 border-b border-ui-border-base bg-ui-bg-base px-5 pt-4 pb-3.5 sm:px-6 sm:py-4">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-ui-border-strong sm:hidden" />
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <DialogTitle className="text-base/6 font-medium text-ui-fg-base">
                    {title}
                  </DialogTitle>
                  {subtitle && (
                    <p className="mt-0.5 text-sm text-ui-fg-subtle">{subtitle}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={t('sheet.closeDialog')}
                  className="relative -me-1 rounded-md p-1.5 text-ui-fg-muted outline-none hover:bg-ui-bg-base-hover hover:text-ui-fg-base focus-visible:shadow-borders-focus"
                >
                  <span className="absolute top-1/2 left-1/2 size-12 -translate-x-1/2 -translate-y-1/2 pointer-fine:hidden" />
                  <X className="size-5 sm:size-4" />
                </button>
              </div>
            </div>

            <div
              className={cn(
                'min-h-0 flex-1 px-5 py-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:px-6 sm:pb-6',
                layout === 'scroll' ? 'overflow-y-auto' : 'flex flex-col overflow-hidden'
              )}
            >
              {children}
            </div>
          </DialogPanel>
        </div>
      </div>
    </Dialog>
  );
}
