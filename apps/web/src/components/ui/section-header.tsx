import type { ReactNode } from 'react';
import { cn } from './cn';

export function Heading({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h1 className={cn('text-lg/7 font-medium tracking-[-0.01em] text-[var(--ui-fg-base)]', className)}>
      {children}
    </h1>
  );
}

export function Subheading({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h2 className={cn('text-sm/5 font-medium text-[var(--ui-fg-base)]', className)}>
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
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ui-border-base)] pb-3.5">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <Heading>{title}</Heading>
          {badge}
        </div>
        <p className="mt-0.5 max-w-[70ch] text-[13px]/5 text-[var(--ui-fg-muted)]">
          {subtitle}
        </p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
