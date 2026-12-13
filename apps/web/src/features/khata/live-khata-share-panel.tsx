import { Copy, ExternalLink } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button, buttonClasses } from '../../components/ui/button';

export interface LiveKhataSharePanelProps {
  liveKhataToken: string;
  onClose: () => void;
}

export function LiveKhataSharePanel({ liveKhataToken, onClose }: LiveKhataSharePanelProps) {
  const { t } = useTranslation(['ledger', 'common']);
  const sharePath = `/khata/${liveKhataToken}`;
  const fullUrl = `${window.location.origin}${sharePath}`;

  function handleCopy() {
    navigator.clipboard?.writeText(fullUrl);
    toast.success(t('share.copied'));
  }

  return (
    <div className="space-y-4">
      <p className="text-sm/6 text-ui-fg-subtle">
        {t('share.description')}
      </p>
      <div className="rounded-lg bg-ui-bg-subtle px-3.5 py-2.5 font-mono-num text-sm break-all text-ui-fg-base shadow-borders-base">
        {fullUrl}
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onClose}>
          {t('common:actions.close')}
        </Button>
        <Button variant="outline" onClick={handleCopy}>
          <Copy className="size-4" />
          {t('common:actions.copyLink')}
        </Button>
        <a
          href={sharePath}
          target="_blank"
          rel="noreferrer"
          className={buttonClasses('primary', 'md')}
        >
          <ExternalLink className="size-4" />
          {t('share.openStatement')}
        </a>
      </div>
    </div>
  );
}
