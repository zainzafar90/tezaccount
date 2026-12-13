import type { ReactNode } from 'react';
import { StatusDot, type BadgeColor } from '../../components/ui/badge';

export interface DashboardStatusLinkProps {
  color: BadgeColor;
  onClick: () => void;
  children: ReactNode;
}

export function DashboardStatusLink({ color, onClick, children }: DashboardStatusLinkProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="cursor-pointer rounded-md outline-none hover:[&_span]:text-[var(--ui-fg-base)] focus-visible:shadow-[var(--ui-shadow-focus)]"
    >
      <StatusDot color={color}>{children}</StatusDot>
    </button>
  );
}
