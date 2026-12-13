import { Trans, useTranslation } from 'react-i18next';
import { Button } from './button';
import { cn } from './cn';

export interface PaginationBarProps {
  page: number;
  pageSize: number;
  total: number;
  flush?: boolean;
  disabled?: boolean;
  onPageChange: (nextPage: number) => void;
}

export function PaginationBar({ page, pageSize, total, flush = false, disabled = false, onPageChange }: PaginationBarProps) {
  const { t } = useTranslation('ui');

  if (total <= pageSize && !flush) {
    return null;
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(page, 0), totalPages - 1);
  const start = total === 0 ? 0 : safePage * pageSize + 1;
  const end = Math.min(total, (safePage + 1) * pageSize);

  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 text-sm text-ui-fg-subtle sm:px-6',
        !flush && 'rounded-lg bg-ui-bg-base shadow-elevation-card-rest'
      )}
    >
      <span className="font-mono-num whitespace-nowrap">
        <Trans
          t={t}
          i18nKey="pagination.showing"
          values={{ start: start.toLocaleString(), end: end.toLocaleString(), total: total.toLocaleString() }}
          components={{ b: <span className="text-ui-fg-base" /> }}
        />
      </span>
      <div className="flex items-center gap-x-2">
        <span className="font-mono-num whitespace-nowrap px-1">
          {t('pagination.page', { page: safePage + 1, pages: totalPages })}
        </span>
        <Button size="xs" variant="ghost" disabled={disabled || safePage <= 0} onClick={() => onPageChange(safePage - 1)}>
          {t('pagination.previous')}
        </Button>
        <Button size="xs" variant="ghost" disabled={disabled || safePage >= totalPages - 1} onClick={() => onPageChange(safePage + 1)}>
          {t('pagination.next')}
        </Button>
      </div>
    </div>
  );
}
