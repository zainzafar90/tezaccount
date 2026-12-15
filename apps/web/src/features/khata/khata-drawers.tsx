import { Copy, ExternalLink } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button, buttonClasses } from '../../components/ui/button';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { CombinedSaleDrawer } from './combined-sale-drawer';
import type { useKhataMutations } from './khata.queries';
import type { BusinessUnitSummary, CustomerKhataView } from './khata.types';
import { useCanDeliver } from '../../app/review-mode';
import type { KhataDrawerKind } from './party-header';
import { ReceivePaymentDrawer } from './receive-payment-drawer';
import { WarrantyClaimDrawer } from './warranty-claim-drawer';

interface LiveKhataSharePanelProps {
  liveKhataToken: string;
  onClose: () => void;
}

function LiveKhataSharePanel({ liveKhataToken, onClose }: LiveKhataSharePanelProps) {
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
        <a href={sharePath} target="_blank" rel="noreferrer" className={buttonClasses('primary', 'md')}>
          <ExternalLink className="size-4" />
          {t('share.openStatement')}
        </a>
      </div>
    </div>
  );
}

export interface KhataDrawersProps {
  drawer: KhataDrawerKind;
  customer: CustomerKhataView;
  isDetailLoading?: boolean;
  today: string;
  businessUnits: BusinessUnitSummary[];
  mutations: ReturnType<typeof useKhataMutations>;
  onClose: () => void;
}

export function KhataDrawers({ drawer, customer, isDetailLoading = false, today, businessUnits, mutations, onClose }: KhataDrawersProps) {
  const canDeliver = useCanDeliver();
  const { t } = useTranslation('ledger');
  const { saleMutation, claimMutation } = mutations;
  const name = customer.businessName;

  return (
    <>
      <ReceivePaymentDrawer partyId={customer.id} open={drawer === 'tranche'} onClose={onClose} />

      <SheetDialog isOpen={drawer === 'sale'} title={t('newBill')} subtitle={t('drawer.saleSubtitle', { name })} size="2xl" onClose={onClose}>
        <CombinedSaleDrawer
          key={`sale-${customer.id}`}
          customerId={customer.id}
          today={today}
          businessUnits={businessUnits}
          isSubmitting={saleMutation.isPending}
          onCancel={onClose}
          onSubmit={(payload) => saleMutation.mutate(payload)}
        />
      </SheetDialog>

      <SheetDialog isOpen={drawer === 'claim'} title={t('logClaim')} subtitle={t('drawer.claimSubtitle', { name })} size="xl" onClose={onClose}>
        {isDetailLoading ? (
          <p className="py-6 text-center text-sm text-ui-fg-muted">{t('drawer.loadingInvoices')}</p>
        ) : (
          <WarrantyClaimDrawer
            key={`claim-${customer.id}`}
            customerId={customer.id}
            invoices={[...customer.invoices].reverse()}
            today={today}
            isSubmitting={claimMutation.isPending}
            onCancel={onClose}
            onSubmit={(payload) => claimMutation.mutate(payload)}
          />
        )}
      </SheetDialog>

      <SheetDialog isOpen={canDeliver && drawer === 'share'} title={t('liveStatementLink')} subtitle={name} size="md" onClose={onClose}>
        <LiveKhataSharePanel liveKhataToken={customer.liveKhataToken} onClose={onClose} />
      </SheetDialog>
    </>
  );
}
