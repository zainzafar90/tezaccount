import type { ReactNode } from 'react';
import { cn } from './cn';

export type BadgeColor = 'emerald' | 'lime' | 'amber' | 'rose' | 'sky' | 'zinc';

export interface BadgeProps {
  color?: BadgeColor;
  children: ReactNode;
  className?: string;
}

const COLOR_CLASSES: Record<BadgeColor, string> = {
  emerald: 'border-emerald-200/80 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-300',
  lime: 'border-lime-200/80 bg-lime-50 text-lime-800 dark:border-lime-900 dark:bg-lime-950/70 dark:text-lime-300',
  amber: 'border-amber-200/80 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/70 dark:text-amber-300',
  rose: 'border-rose-200/80 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/70 dark:text-rose-300',
  sky: 'border-sky-200/80 bg-sky-50 text-sky-800 dark:border-sky-900 dark:bg-sky-950/70 dark:text-sky-300',
  zinc: 'border-[var(--ui-border-base)] bg-[var(--ui-bg-subtle)] text-[var(--ui-fg-subtle)]',
};

export function Badge({ color = 'zinc', children, className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex w-fit shrink-0 items-center gap-x-1.5 rounded-md border px-1.5 py-0.5 text-xs/4 font-medium whitespace-nowrap',
        COLOR_CLASSES[color],
        className
      )}
    >
      {children}
    </span>
  );
}
