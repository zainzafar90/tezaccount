import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

export function Container({ className, ...props }: HTMLAttributes<HTMLElement>) {
  return (
    <section
      className={cn('divide-y divide-ui-border-base rounded-lg bg-ui-bg-base shadow-elevation-card-rest', className)}
      {...props}
    />
  );
}

export interface ContainerHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
  level?: 'h1' | 'h2';
  className?: string;
}

export function ContainerHeader({ title, subtitle, badge, actions, level = 'h2', className }: ContainerHeaderProps) {
  const TitleTag = level;

  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-4 sm:px-6', className)}>
      <div className="min-w-0 flex-1 basis-56">
        <div className="flex flex-wrap items-center gap-2">
          <TitleTag className={cn('font-medium text-ui-fg-base', level === 'h1' ? 'text-lg/7' : 'text-base/6')}>{title}</TitleTag>
          {badge}
        </div>
        {subtitle && <p className="mt-0.5 max-w-[70ch] text-sm text-ui-fg-subtle">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function ContainerSection({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-4 py-4 sm:px-6', className)} {...props} />;
}
