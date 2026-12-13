import { Trans, useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './button';
import { cn } from './cn';

export interface PaginationBarProps {
  page: number;
  pageSize: number;
  total: number;
  disabled?: boolean;
  flush?: boolean;
  onPageChange: (nextPage: number) => void;
}

export function PaginationBar({ page, pageSize, total, disabled = false, flush = false, onPageChange }: PaginationBarProps) {
  const { t } = useTranslation('ui');

  if (total <= pageSize && page === 0) {
    return null;
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(page, 0), totalPages - 1);
  const start = safePage * pageSize + 1;
  const end = Math.min(total, (safePage + 1) * pageSize);

  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ui-fg-subtle)]',
        flush
          ? 'px-4 py-2.5 sm:px-6'
          : 'rounded-lg bg-[var(--ui-bg-base)] px-3.5 py-2 shadow-[var(--ui-elevation-card-rest)]'
      )}
    >
      <span className="font-mono-num">
        <Trans
          t={t}
          i18nKey="pagination.showing"
          values={{ start: start.toLocaleString(), end: end.toLocaleString(), total: total.toLocaleString() }}
          components={{ b: <strong className="font-medium text-[var(--ui-fg-base)]" /> }}
        />
      </span>
      <div className="flex items-center gap-1">
        <span className="px-2 font-mono-num text-xs text-[var(--ui-fg-muted)]">
          {t('pagination.page', { page: safePage + 1, pages: totalPages })}
        </span>
        <Button size="xs" variant="ghost" disabled={disabled || safePage <= 0} onClick={() => onPageChange(safePage - 1)}>
          <ChevronLeft className="size-3.5 rtl:rotate-180" /> {t('pagination.previous')}
        </Button>
        <Button size="xs" variant="ghost" disabled={disabled || safePage >= totalPages - 1} onClick={() => onPageChange(safePage + 1)}>
          {t('pagination.next')} <ChevronRight className="size-3.5 rtl:rotate-180" />
        </Button>
      </div>
    </div>
  );
}
