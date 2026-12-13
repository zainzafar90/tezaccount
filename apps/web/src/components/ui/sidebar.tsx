import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

export const SIDEBAR_ITEM_BASE =
  'flex h-9 w-full cursor-pointer items-center gap-x-2 rounded-md px-2 text-start text-sm font-medium outline-none transition-colors duration-150 focus-visible:shadow-borders-focus sm:h-8 lg:h-7';

export const SIDEBAR_ITEM_IDLE = 'text-ui-fg-subtle hover:bg-ui-bg-subtle-hover hover:text-ui-fg-base';

export const SIDEBAR_ITEM_CURRENT = 'bg-ui-bg-base text-ui-fg-base shadow-elevation-card-rest hover:bg-ui-bg-base';

export function Sidebar({ children, className, ...rest }: HTMLAttributes<HTMLElement> & { children: ReactNode }) {
  return (
    <nav {...rest} className={cn('flex h-full min-h-0 flex-col bg-ui-bg-subtle', className)}>
      {children}
    </nav>
  );
}

export function SidebarDivider({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn('mx-3 h-px shrink-0 border-t border-dashed border-ui-border-strong', className)} />;
}

export function SidebarHeader({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <>
      <div className={cn('flex flex-col p-3', className)}>{children}</div>
      <SidebarDivider />
    </>
  );
}

export function SidebarBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex flex-1 flex-col gap-y-3 overflow-y-auto p-3', className)}>{children}</div>;
}

export function SidebarFooter({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <>
      <SidebarDivider />
      <div className={cn('flex flex-col p-3', className)}>{children}</div>
    </>
  );
}

export function SidebarHeading({ children }: { children: ReactNode }) {
  return <h3 className="flex h-7 items-center px-2 text-sm font-medium text-ui-fg-muted">{children}</h3>;
}

export function SidebarSection({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-y-0.5">{children}</div>;
}

export interface SidebarItemProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  isCurrent?: boolean;
  badge?: ReactNode;
}

export function SidebarItem({ isCurrent = false, badge, className, children, ...props }: SidebarItemProps) {
  return (
    <button
      type="button"
      aria-current={isCurrent ? 'page' : undefined}
      className={cn(SIDEBAR_ITEM_BASE, isCurrent ? SIDEBAR_ITEM_CURRENT : SIDEBAR_ITEM_IDLE, className)}
      {...props}
    >
      <span className="flex min-w-0 flex-1 items-center gap-x-2">{children}</span>
      {badge}
    </button>
  );
}
