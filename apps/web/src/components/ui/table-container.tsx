import type { ReactNode } from 'react';
import { cn } from './cn';

export interface TableContainerProps {
  children: ReactNode;
  className?: string;
  stickyHeader?: boolean;
  flush?: boolean;
}

const MEDUSA_TABLE_STYLES = [
  '[&_table]:text-[13px]/5 [&_table]:text-[var(--ui-fg-subtle)]',
  '[&_thead]:bg-[var(--ui-bg-subtle)]',
  '[&_thead_tr]:border-b [&_thead_tr]:border-[var(--ui-border-base)]',
  '[&_thead_th:not([data-allow-wrap="true"])]:whitespace-nowrap [&_thead_th]:py-2.5 [&_thead_th]:text-xs/4 [&_thead_th]:font-medium [&_thead_th]:text-[var(--ui-fg-muted)]',
  '[&_tbody_tr]:border-b [&_tbody_tr]:border-[var(--ui-border-base)] [&_tbody_tr:last-child]:border-b-0 [&_tbody_tr]:transition-colors',
  '[&_tbody_tr:hover]:bg-[var(--ui-bg-base-hover)]',
].join(' ');

const FLUSH_EDGE_PADDING = [
  '[&_thead_th:first-child]:ps-4 sm:[&_thead_th:first-child]:ps-6',
  '[&_tbody_td:first-child]:ps-4 sm:[&_tbody_td:first-child]:ps-6',
  '[&_thead_th:last-child]:pe-4 sm:[&_thead_th:last-child]:pe-6',
  '[&_tbody_td:last-child]:pe-4 sm:[&_tbody_td:last-child]:pe-6',
].join(' ');

export function TableContainer({ children, className, stickyHeader = false, flush = false }: TableContainerProps) {
  const frameClass = flush
    ? FLUSH_EDGE_PADDING
    : 'rounded-lg bg-[var(--ui-bg-base)] shadow-[var(--ui-elevation-card-rest)]';

  if (stickyHeader) {
    return (
      <div
        className={cn(
          'min-h-0 flex-1 overflow-auto',
          frameClass,
          '[&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-10 [&_thead_th]:bg-[var(--ui-bg-subtle)]',
          '[&_thead_th]:shadow-[inset_0_-1px_0_0_var(--ui-border-base)]',
          MEDUSA_TABLE_STYLES,
          className
        )}
      >
        {children}
      </div>
    );
  }

  return (
    <div
      className={cn(
        'overflow-x-auto',
        frameClass,
        MEDUSA_TABLE_STYLES,
        className
      )}
    >
      <div className="inline-block min-w-full align-middle">{children}</div>
    </div>
  );
}
