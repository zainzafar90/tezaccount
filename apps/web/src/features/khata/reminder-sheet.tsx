import { MessageCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../app/locale-context';
import { Button } from '../../components/ui/button';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { buildReminderMessage, buildReminderUrl, sendReminder, type ReminderInput } from './khata-reminder';

export interface ReminderPanelProps {
  message: string;
  onSend: () => void;
  onCancel: () => void;
}

export function ReminderPanel({ message, onSend, onCancel }: ReminderPanelProps) {
  const { t } = useTranslation('ledger');

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm font-medium text-ui-fg-base">
          {t('reminder.preview')}
        </p>
        <p className="mt-2 whitespace-pre-wrap rounded-lg bg-ui-bg-subtle p-3 text-sm text-ui-fg-base shadow-borders-base">
          {message}
        </p>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel}>
          {t('reminder.cancel')}
        </Button>
        <Button variant="primary" onClick={onSend}>
          <MessageCircle className="size-4" />
          {t('reminder.send')}
        </Button>
      </div>
    </div>
  );
}

export interface ReminderSheetProps {
  open: boolean;
  input: Omit<ReminderInput, 'currencyPrefix'>;
  onClose: () => void;
}

export function ReminderSheet({ open, input, onClose }: ReminderSheetProps) {
  const { t } = useTranslation('ledger');
  const { currencyPrefix } = useLocale();
  const fullInput = { ...input, currencyPrefix };
  const message = buildReminderMessage(t, fullInput);

  function handleSend() {
    sendReminder(buildReminderUrl(fullInput, message), (url, target, features) => window.open(url, target, features));
    onClose();
  }

  return (
    <SheetDialog isOpen={open} title={t('reminder.title')} subtitle={input.name} size="md" onClose={onClose}>
      <ReminderPanel message={message} onSend={handleSend} onCancel={onClose} />
    </SheetDialog>
  );
}
