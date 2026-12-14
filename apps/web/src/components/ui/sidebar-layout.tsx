import { Dialog, DialogBackdrop, DialogPanel } from '@headlessui/react';
import { useTranslation } from 'react-i18next';
import { Menu, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from './cn';
import { useSidebarRail } from './use-sidebar-rail';

const RAIL_MOTION = 'duration-200 ease-[var(--ease-out-ui)] motion-reduce:transition-none';

export interface SidebarLayoutProps {
  isMobileSidebarOpen: boolean;
  onMobileSidebarChange: (open: boolean) => void;
  mobileHeader: ReactNode;
  renderSidebar: (isRail: boolean, onToggleRail?: () => void) => ReactNode;
  topBar?: ReactNode;
  mobileBottomNav?: ReactNode;
  fillViewport?: boolean;
  isRailAllowed?: boolean;
  children: ReactNode;
}

function MobileDrawer({ isOpen, onChange, children }: { isOpen: boolean; onChange: (open: boolean) => void; children: ReactNode }) {
  const { t } = useTranslation('ui');

  return (
    <Dialog open={isOpen} onClose={() => onChange(false)} className="relative z-50 lg:hidden">
      <DialogBackdrop transition className="fixed inset-0 bg-ui-bg-overlay transition-opacity duration-200 ease-out data-closed:opacity-0" />
      <div className="fixed inset-0 flex">
        <DialogPanel
          transition
          className="w-full max-w-[18rem] p-2 transition-transform duration-200 [transition-timing-function:var(--ease-drawer)] data-closed:-translate-x-full rtl:data-closed:translate-x-full"
        >
          <div className="flex h-full flex-col overflow-hidden rounded-lg bg-ui-bg-subtle shadow-elevation-modal">
            <div className="flex shrink-0 justify-end px-2 pt-2">
              <button
                type="button"
                onClick={() => onChange(false)}
                aria-label={t('nav.close')}
                className="rounded-md p-1.5 text-ui-fg-muted outline-none hover:bg-ui-bg-subtle-hover hover:text-ui-fg-base focus-visible:shadow-borders-focus"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
}

export function SidebarLayout({
  isMobileSidebarOpen,
  onMobileSidebarChange,
  mobileHeader,
  renderSidebar,
  topBar,
  mobileBottomNav,
  fillViewport = false,
  isRailAllowed = true,
  children,
}: SidebarLayoutProps) {
  const { t } = useTranslation('ui');
  const rail = useSidebarRail();
  const isRail = isRailAllowed && rail.isRail;

  return (
    <div className={cn('relative isolate flex min-h-dvh w-full bg-ui-bg-subtle max-lg:flex-col', fillViewport && 'lg:h-dvh')}>
      <div
        data-sidebar-rail={isRail ? 'collapsed' : 'expanded'}
        className={cn(
          'fixed inset-y-0 start-0 overflow-hidden border-e border-ui-border-base bg-ui-bg-subtle max-lg:hidden',
          RAIL_MOTION,
          'transition-[width]',
          isRail ? 'w-16' : 'w-[220px]'
        )}
      >
        <div className="h-full w-[220px]">{renderSidebar(isRail, isRailAllowed ? rail.toggleRail : undefined)}</div>
      </div>

      <MobileDrawer isOpen={isMobileSidebarOpen} onChange={onMobileSidebarChange}>
        {renderSidebar(false)}
      </MobileDrawer>

      <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-ui-border-base bg-ui-bg-subtle/95 px-3 py-2 backdrop-blur lg:hidden">
        <button
          type="button"
          onClick={() => onMobileSidebarChange(true)}
          aria-label={t('nav.open')}
          className="relative shrink-0 rounded-md p-2 text-ui-fg-subtle outline-none hover:bg-ui-bg-subtle-hover focus-visible:shadow-borders-focus"
        >
          <span className="absolute top-1/2 left-1/2 size-12 -translate-x-1/2 -translate-y-1/2" />
          <Menu className="size-5" />
        </button>
        <div className="min-w-0 flex-1">{mobileHeader}</div>
      </header>

      <main
        className={cn(
          'flex min-w-0 flex-1 flex-col pb-20 transition-[padding] lg:pb-0',
          RAIL_MOTION,
          isRail ? 'lg:ps-16' : 'lg:ps-[220px]',
          fillViewport && 'lg:min-h-0'
        )}
      >
        {topBar && <div className="shrink-0 border-b border-ui-border-base px-3 py-2 lg:px-4">{topBar}</div>}
        <div className={cn('mx-auto flex w-full min-w-0 max-w-[1600px] grow flex-col p-3 lg:p-4', fillViewport && 'lg:min-h-0')}>
          <div data-page-content="" className={fillViewport ? 'min-w-0 lg:flex lg:min-h-0 lg:w-full lg:flex-1 lg:flex-col' : 'min-w-0'}>{children}</div>
        </div>
      </main>

      {mobileBottomNav}
    </div>
  );
}
