import { useTranslation } from 'react-i18next';
import { AlertCircle } from 'lucide-react';
import { formatApiError } from '../../app/api-error-message';
import { Button } from './button';

export interface QueryErrorStateProps {
  title: string;
  error?: unknown;
  onRetry?: () => void;
}

export function QueryErrorState({ title, error, onRetry }: QueryErrorStateProps) {
  const { t } = useTranslation('common');
  const detail = formatApiError(error, t);

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-ui-tag-red-border bg-ui-tag-red-bg p-4 text-sm text-ui-tag-red-text"
    >
      <div className="flex items-center gap-2">
        <AlertCircle className="size-4 shrink-0" />
        <span>{detail ? `${title}: ${detail}` : title}</span>
      </div>
      {onRetry && (
        <Button size="xs" variant="outline" onClick={onRetry}>
          {t('actions.retry')}
        </Button>
      )}
    </div>
  );
}
