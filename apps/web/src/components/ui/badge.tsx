import type { ReactNode } from 'react';
import { cn } from './cn';

export type BadgeColor = 'emerald' | 'lime' | 'amber' | 'rose' | 'sky' | 'zinc';

export interface BadgeProps {
  color?: BadgeColor;
  children: ReactNode;
  className?: string;
}

const COLOR_CLASSES: Record<BadgeColor, string> = {
  emerald: 'border-ui-tag-green-border bg-ui-tag-green-bg text-ui-tag-green-text [&_svg]:text-ui-tag-green-icon',
  lime: 'border-ui-tag-green-border bg-ui-tag-green-bg text-ui-tag-green-text [&_svg]:text-ui-tag-green-icon',
  amber: 'border-ui-tag-orange-border bg-ui-tag-orange-bg text-ui-tag-orange-text [&_svg]:text-ui-tag-orange-icon',
  rose: 'border-ui-tag-red-border bg-ui-tag-red-bg text-ui-tag-red-text [&_svg]:text-ui-tag-red-icon',
  sky: 'border-ui-tag-blue-border bg-ui-tag-blue-bg text-ui-tag-blue-text [&_svg]:text-ui-tag-blue-icon',
  zinc: 'border-ui-tag-neutral-border bg-ui-tag-neutral-bg text-ui-tag-neutral-text [&_svg]:text-ui-tag-neutral-icon',
};

export const STATUS_DOT_CLASSES: Record<BadgeColor, string> = {
  emerald: 'bg-ui-tag-green-icon',
  lime: 'bg-ui-tag-green-icon',
  amber: 'bg-ui-tag-orange-icon',
  rose: 'bg-ui-tag-red-icon',
  sky: 'bg-ui-tag-blue-icon',
  zinc: 'bg-ui-tag-neutral-icon',
};

export function Badge({ color = 'zinc', children, className }: BadgeProps) {
  return (
    <span
      className={cn(
        'box-border inline-flex h-5 items-center gap-x-1 whitespace-nowrap rounded-md border px-1.5 text-xs font-medium',
        COLOR_CLASSES[color],
        className
      )}
    >
      {children}
    </span>
  );
}

export interface StatusDotProps {
  color?: BadgeColor;
  children: ReactNode;
  className?: string;
}

export function StatusDot({ color = 'zinc', children, className }: StatusDotProps) {
  return (
    <span className={cn('inline-flex items-center gap-x-2 whitespace-nowrap text-sm text-ui-fg-subtle', className)}>
      <span role="presentation" className="flex h-5 w-1.5 shrink-0 items-center justify-center">
        <span className={cn('size-1.5 rounded-[1.5px] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.12)]', STATUS_DOT_CLASSES[color])} />
      </span>
      <span>{children}</span>
    </span>
  );
}
