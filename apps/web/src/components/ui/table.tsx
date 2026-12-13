import type { HTMLAttributes, ReactNode, TableHTMLAttributes, TdHTMLAttributes, ThHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from './cn';

type Align = 'start' | 'end' | 'center';

const ALIGN_CLASSES: Record<Align, string> = {
  start: 'text-start',
  end: 'text-end',
  center: 'text-center',
};

export function Table({ className, ...props }: TableHTMLAttributes<HTMLTableElement>) {
  return <table className={cn('w-full text-start text-sm text-ui-fg-subtle', className)} {...props} />;
}

export function TableHead({ className, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={cn('border-b border-ui-border-base bg-ui-bg-subtle', className)} {...props} />;
}

export interface TableHeaderCellProps extends Omit<ThHTMLAttributes<HTMLTableCellElement>, 'align'> {
  align?: Align;
}

export function TableHeaderCell({ align = 'start', className, ...props }: TableHeaderCellProps) {
  return (
    <th
      scope="col"
      className={cn('h-10 whitespace-nowrap px-4 text-sm font-medium text-ui-fg-subtle first:ps-6 last:pe-6', ALIGN_CLASSES[align], className)}
      {...props}
    />
  );
}

export function TableBody({ className, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className={cn('divide-y divide-ui-border-base', className)} {...props} />;
}

export interface TableRowProps extends HTMLAttributes<HTMLTableRowElement> {
  isSelected?: boolean;
}

export function TableRow({ isSelected = false, className, ...props }: TableRowProps) {
  return (
    <tr
      data-selected={isSelected || undefined}
      className={cn('bg-ui-bg-base transition-colors hover:bg-ui-bg-base-hover data-selected:bg-ui-bg-highlight', className)}
      {...props}
    />
  );
}

export interface TableCellProps extends Omit<TdHTMLAttributes<HTMLTableCellElement>, 'align'> {
  align?: Align;
  isNumeric?: boolean;
}

export function TableCell({ align = 'start', isNumeric = false, className, ...props }: TableCellProps) {
  return (
    <td
      className={cn(
        'h-12 px-4 py-2 first:ps-6 last:pe-6',
        ALIGN_CLASSES[isNumeric ? 'end' : align],
        isNumeric && 'font-mono-num whitespace-nowrap',
        className
      )}
      {...props}
    />
  );
}

export function TableEmptyRow({ colSpan, children }: { colSpan: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-6 py-10 text-sm text-ui-fg-muted">
        <div className="sticky start-6 max-w-[calc(100vw-4.5rem)] whitespace-normal text-center lg:max-w-[calc(100vw-19rem)]">{children}</div>
      </td>
    </tr>
  );
}

export function TableActionsHeaderCell({ className }: { className?: string }) {
  const { t } = useTranslation('common');

  return (
    <th scope="col" className={cn('ui-actions relative h-10 w-[4.5rem] px-4 last:pe-6 sm:w-16', className)}>
      <span className="sr-only">{t('fields.actions')}</span>
    </th>
  );
}

export function TableActionsCell({ children, className }: { children: ReactNode; className?: string }) {
  return <td className={cn('w-[4.5rem] px-4 py-2 text-end last:pe-6 sm:w-16', className)}>{children}</td>;
}
