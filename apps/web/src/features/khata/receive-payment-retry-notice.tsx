import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button';

export interface ReceivePaymentRetryNoticeProps {
  onStartOver: () => void;
}

export function ReceivePaymentRetryNotice({ onStartOver }: ReceivePaymentRetryNoticeProps) {
  const { t } = useTranslation('ledger');

  return (
    <div role="alert" className="space-y-2 rounded-lg border border-ui-tag-orange-border bg-ui-tag-orange-bg px-3 py-2 text-sm text-ui-tag-orange-text">
      <p>{t('receive.retryNotice')}</p>
      <Button type="button" size="xs" variant="outline" onClick={onStartOver}>{t('receive.startOver')}</Button>
    </div>
  );
}
