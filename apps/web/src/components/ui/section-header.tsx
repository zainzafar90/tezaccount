import type { ReactNode } from 'react';
import { cn } from './cn';

export function Heading({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h1 className={cn('text-base/6 font-medium tracking-tight text-ui-fg', className)}>
      {children}
    </h1>
  );
}

export function Subheading({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h2 className={cn('text-base/7 font-semibold text-zinc-950 sm:text-sm/6 dark:text-white', className)}>
      {children}
    </h2>
  );
}

export interface SectionHeaderProps {
  title: string;
  subtitle: string;
  badge?: ReactNode;
  actions?: ReactNode;
}

export function SectionHeader({ title, subtitle, badge, actions }: SectionHeaderProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ui pb-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <Heading>{title}</Heading>
          {badge}
        </div>
        <p className="mt-0.5 max-w-[65ch] text-sm/5 text-ui-muted">
          {subtitle}
        </p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
