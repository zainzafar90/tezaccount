import type { ReactNode } from 'react';
import { cn } from './cn';

export function Heading({ children, className }: { children: ReactNode; className?: string }) {
  return <h1 className={cn('text-lg/7 font-medium text-ui-fg-base', className)}>{children}</h1>;
}

export function Subheading({ children, className }: { children: ReactNode; className?: string }) {
  return <h2 className={cn('text-base/6 font-medium text-ui-fg-base', className)}>{children}</h2>;
}

export interface SectionHeaderProps {
  title: string;
  subtitle: string;
  badge?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function SectionHeader({ title, subtitle, badge, actions, className }: SectionHeaderProps) {
  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-x-4 gap-y-3', className)}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <Heading>{title}</Heading>
          {badge}
        </div>
        <p className="mt-0.5 max-w-[70ch] text-sm text-ui-fg-subtle">{subtitle}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
