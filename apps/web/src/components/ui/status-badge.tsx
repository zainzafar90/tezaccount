import { useTranslation } from 'react-i18next';
import type { BadgeColor } from './badge';
import { cn } from './cn';
import { STATUS_MAP, type StatusKey } from './status-badge-map';

type StatusTranslate = (key: StatusKey) => string;

const DOT_CLASSES: Record<BadgeColor, string> = {
  emerald: 'bg-emerald-500',
  lime: 'bg-lime-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  sky: 'bg-sky-500',
  zinc: 'bg-zinc-400 dark:bg-zinc-500',
};

export function resolveStatusBadge(status: string, t: StatusTranslate): { label: string; color: BadgeColor } {
  const key = status.trim().toLowerCase();
  const mapped = STATUS_MAP[key];

  if (mapped) {
    return { label: t(mapped.key), color: mapped.color };
  }

  const label = key
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

  return { label: label || t('status.unknown'), color: 'zinc' };
}

export interface StatusBadgeProps {
  status: string;
  label?: string;
  className?: string;
}

export function StatusBadge({ status, label, className }: StatusBadgeProps) {
  const { t } = useTranslation('common');
  const resolved = resolveStatusBadge(status, t);

  return (
    <span
      className={cn(
        'inline-flex w-fit shrink-0 select-none items-center gap-x-1.5 rounded-md border border-[var(--ui-border-base)] bg-[var(--ui-bg-subtle)] px-1.5 py-0.5 text-xs/4 font-medium whitespace-nowrap text-[var(--ui-fg-subtle)]',
        className
      )}
    >
      <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-[2px]', DOT_CLASSES[resolved.color])} />
      <span>{label ?? resolved.label}</span>
    </span>
  );
}
