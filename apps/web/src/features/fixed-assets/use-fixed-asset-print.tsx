import { useState } from 'react';
import { VoucherPdfModal } from '../../components/ui/voucher-pdf-modal';
import { canViewPurchaseAmounts, hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { usePrintTemplateLabels } from '../settings/print-template-labels';

interface PrintTarget {
  id: string;
  number: string;
  org?: string;
  user?: string;
}

export function useFixedAssetPrint(hidden: boolean) {
  const { data: session } = useSessionQuery();
  const labels = usePrintTemplateLabels();
  const [target, setTarget] = useState<PrintTarget>();
  const org = session?.organization?.id;
  const user = session?.user.id;
  const canPrint = !hidden && canViewPurchaseAmounts(session)
    && hasSessionPermission(session, 'asset_register', 'view') && hasSessionPermission(session, 'asset_reports', 'print');

  function open(id: string, number: string) {
    setTarget({ id, number, org, user });
  }

  const preview = target && org === target.org && user === target.user && canPrint && (
    <VoucherPdfModal
      isOpen
      title={labels.types.FA + ' · ' + target.number}
      filename={'FA-' + target.number.replace(/[^\p{L}\p{N}._-]+/gu, '-')}
      basePdfUrl={'/api/fixed-assets/' + target.id + '/pdf'}
      documentType="FA"
      onClose={() => setTarget(undefined)}
    />
  );

  return { canPrint, open, preview };
}
