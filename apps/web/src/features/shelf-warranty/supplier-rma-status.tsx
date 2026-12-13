import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';
import { StatusLabel } from '../../components/ui/status-badge';

const RMA_STATUS_KEYS: Record<string, ParseKeys<'warranty'>> = {
  open_with_supplier: 'rma.status.openWithSupplier',
  unrecoverable: 'rma.status.unrecoverable',
  supplier_replacement: 'rma.status.supplierReplacement',
  supplier_credit: 'rma.status.supplierCredit',
  written_off: 'rma.status.writtenOff',
  not_required: 'rma.status.notRequired',
  needs_review: 'rma.status.needsReview',
  customer_logged: 'rma.status.customerLogged',
};

export function SupplierRmaStatus({ status }: { status: string }) {
  const { t } = useTranslation('warranty');
  const key = RMA_STATUS_KEYS[status];
  const label = key ? t(key) : status.replace(/_/g, ' ');
  const recovered = status === 'supplier_replacement' || status === 'supplier_credit';

  if (status === 'unrecoverable' || status === 'written_off') {
    return <StatusLabel color="rose" label={label} />;
  }

  return <StatusLabel color={recovered ? 'emerald' : 'amber'} label={label} />;
}
