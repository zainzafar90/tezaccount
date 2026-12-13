import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

export function Sidebar({ children, className }: { children: ReactNode; className?: string }) {
  return <nav className={cn('flex h-full min-h-0 flex-col bg-[var(--ui-bg-subtle)]', className)}>{children}</nav>;
}

export function SidebarHeader({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col px-3 py-3', className)}>
      {children}
      <div className="ui-divider-dashed mt-3" />
    </div>
  );
}

export function SidebarBody({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-1 flex-col gap-4 overflow-y-auto px-3 py-2', className)}>
      {children}
    </div>
  );
}

export function SidebarFooter({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col px-3 pb-3', className)}>
      <div className="ui-divider-dashed mb-2.5" />
      {children}
    </div>
  );
}

export function SidebarHeading({ children }: { children: ReactNode }) {
  return (
    <h3 className="mb-1 px-2 text-[11px]/4 font-medium tracking-wide text-[var(--ui-fg-muted)]">{children}</h3>
  );
}

export function SidebarSection({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-0.5">{children}</div>;
}

export interface SidebarItemProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  isCurrent?: boolean;
  badge?: ReactNode;
}

export function SidebarItem({
  isCurrent = false,
  badge,
  className,
  children,
  ...props
}: SidebarItemProps) {
  return (
    <span className="relative">
      <button
        type="button"
        className={cn(
          'flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-md px-2 text-start text-[13px]/5 font-medium transition-[background-color,color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 sm:h-8',
          isCurrent
            ? 'bg-[var(--ui-bg-base)] text-[var(--ui-fg-base)] shadow-[var(--ui-elevation-card-rest)]'
            : 'text-[var(--ui-fg-subtle)] hover:bg-[var(--ui-bg-subtle-hover)] hover:text-[var(--ui-fg-base)]',
          className
        )}
        {...props}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2.5">{children}</span>
        {badge}
      </button>
    </span>
  );
}
