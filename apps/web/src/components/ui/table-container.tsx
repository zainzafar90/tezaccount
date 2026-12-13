import type { ReactNode } from 'react';
import { cn } from './cn';

export interface TableContainerProps {
  children: ReactNode;
  className?: string;
  stickyHeader?: boolean;
  flush?: boolean;
}

export const TABLE_NORMALIZE = cn(
  '[&_thead_tr]:border-b [&_thead_tr]:border-ui-border-base [&_thead_tr]:bg-ui-bg-subtle',
  '[&_thead_th]:whitespace-nowrap [&_thead_th]:text-sm [&_thead_th]:font-medium [&_thead_th]:normal-case [&_thead_th]:tracking-normal [&_thead_th]:text-ui-fg-subtle',
  '[&_tfoot_tr]:bg-ui-bg-subtle',
  '[:where(&)_tbody_td]:text-sm [:where(&)_tbody_tr]:transition-colors [:where(&)_tbody_tr:hover]:bg-ui-bg-base-hover'
);

const CARD = 'rounded-lg bg-ui-bg-base shadow-elevation-card-rest';

export function TableContainer({ children, className, stickyHeader = false, flush = false }: TableContainerProps) {
  if (stickyHeader) {
    return (
      <div
        className={cn(
          'relative min-h-0 flex-1 overflow-auto',
          !flush && CARD,
          TABLE_NORMALIZE,
          '[&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-10 [&_thead_th]:bg-ui-bg-subtle [&_thead_th]:shadow-[inset_0_-1px_0_0_var(--border-base)]',
          className
        )}
      >
        {children}
      </div>
    );
  }

  return (
    <div className={cn('relative overflow-x-auto overscroll-x-contain whitespace-nowrap', !flush && CARD, TABLE_NORMALIZE, className)}>
      <div className="inline-block min-w-full align-middle">{children}</div>
    </div>
  );
}
