import type { ReactNode } from 'react';
import { cn } from './cn';

export interface TableContainerProps {
  children: ReactNode;
  className?: string;
  stickyHeader?: boolean;
}

export function TableContainer({ children, className, stickyHeader = false }: TableContainerProps) {
  return (
    <div className={cn('ui-table ui-card min-w-0 overflow-auto', stickyHeader && 'min-h-0 flex-1 [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-10', className)}>
      {children}
    </div>
  );
}
