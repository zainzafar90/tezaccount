import { useState } from 'react';
import type { TFunction } from 'i18next';
import { ArrowDownLeft, ArrowLeft, ExternalLink, FileText, MessageCircle, Plus, ShieldAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { useCanDeliver, useReviewMode } from '../../app/review-mode';
import { buildWhatsAppShareUrl } from '../../app/whatsapp-share';
import { ActionMenu } from '../../components/ui/action-menu';
import { Button } from '../../components/ui/button';
import { Container, ContainerSection } from '../../components/ui/container';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import type { CustomerKhataView } from './khata.types';

export type KhataDrawerKind = 'none' | 'tranche' | 'sale' | 'claim' | 'share';

export interface ReminderInput {
  name: string;
  org: string;
  netBalance: number;
  currencyPrefix: string;
  phone: string;
}

export function canRemind(netBalance: number): boolean {
  return netBalance > 0;
}

export function buildReminderMessage(t: TFunction<'ledger'>, input: ReminderInput): string {
  return t('reminder.message', {
    name: input.name,
    org: input.org,
    amount: formatDisplayCurrency(input.netBalance, input.currencyPrefix),
  });
}

export function buildReminderUrl(input: ReminderInput, message: string): string {
  return buildWhatsAppShareUrl(input.phone, message);
}

export function sendReminder(url: string, open: (url: string, target: string, features: string) => unknown): void {
  open(url, '_blank', 'noopener,noreferrer');
}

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

export interface PartyHeaderProps {
  customer: CustomerKhataView;
  orgName: string;
  onBackMobile: () => void;
  onOpenDrawer: (kind: Exclude<KhataDrawerKind, 'none'>) => void;
  onOpenStatement: () => void;
}

export function PartyHeader({ customer, orgName, onBackMobile, onOpenDrawer, onOpenStatement }: PartyHeaderProps) {
  const review = useReviewMode();
  const canDeliver = useCanDeliver();
  const { t } = useTranslation('ledger');
  const { currencyPrefix } = useLocale();
  const [isReminderOpen, setIsReminderOpen] = useState(false);

  return (
    <Container>
      <ContainerSection className="space-y-3">
        <button
          type="button"
          onClick={onBackMobile}
          className="inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-ui-fg-subtle outline-none hover:text-ui-fg-base focus-visible:shadow-borders-focus lg:hidden"
        >
          <ArrowLeft className="size-4 rtl:rotate-180" />
          {t('backToParties')}
        </button>

        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <h2 className="text-lg/7 font-medium text-ui-fg-base">{customer.businessName}</h2>
              <span className="font-mono-num text-sm text-ui-fg-muted">{customer.accountNumber}</span>
            </div>
            <p className="mt-0.5 text-sm text-ui-fg-subtle">
              {t('header.billedPaid', {
                phone: customer.phone,
                billed: formatDisplayCurrency(customer.totalBilled, currencyPrefix),
                paid: formatDisplayCurrency(customer.totalCollected, currencyPrefix),
              })}
            </p>
          </div>

          <div className="sm:text-end">
            <p className="text-sm text-ui-fg-subtle">{t('openLedgerBalance')}</p>
            <p className="font-mono-num text-xl/7 font-medium text-emerald-700 dark:text-emerald-400">
              {formatDisplayCurrency(customer.openReceivable, currencyPrefix)}
            </p>
          </div>
        </div>
      </ContainerSection>

      <ContainerSection className="flex flex-wrap items-center gap-2 py-3">
        <Button size="sm" variant="primary" disabled={review} onClick={() => onOpenDrawer('tranche')} className="max-lg:hidden">
          <ArrowDownLeft className="size-3.5" />
          {t('gotPayment')}
        </Button>
        <Button size="sm" variant="dark" disabled={review} onClick={() => onOpenDrawer('sale')} className="max-lg:hidden">
          <Plus className="size-3.5" />
          {t('newBill')}
        </Button>
        <Button size="sm" variant="outline" disabled={!canDeliver || !canRemind(customer.openReceivable)} onClick={() => setIsReminderOpen(true)}>
          <MessageCircle className="size-3.5 text-emerald-600 dark:text-emerald-400" />
          {t('whatsAppReminder')}
        </Button>
        <Button size="sm" variant="outline" onClick={onOpenStatement}>
          <FileText className="size-3.5" />
          {t('monthlyLedger')}
        </Button>

        {!review && (
          <div className="sm:ms-auto">
            <ActionMenu
              label={t('header.more')}
              items={[
                { label: t('logClaim'), icon: <ShieldAlert className="size-3.5 text-ui-fg-error" />, onClick: () => onOpenDrawer('claim') },
                ...canDeliver ? [{
                  label: t('liveStatementLink'), icon: <ExternalLink className="size-3.5 text-ui-fg-muted" />, onClick: () => onOpenDrawer('share'),
                }] : [],
              ]}
            />
          </div>
        )}
      </ContainerSection>
      <ReminderSheet
        open={canDeliver && isReminderOpen}
        input={{ name: customer.businessName, org: orgName, netBalance: customer.openReceivable, phone: customer.phone }}
        onClose={() => setIsReminderOpen(false)}
      />
    </Container>
  );
}
