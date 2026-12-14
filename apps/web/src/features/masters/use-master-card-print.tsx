import { Printer } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { RowAction } from '../../components/ui/row-action-menu';
import { VoucherPdfModal } from '../../components/ui/voucher-pdf-modal';
import { hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { usePrintTemplateLabels } from '../settings/print-template-labels';
import type { ApiEntity } from './masters-directory-rows';

const types = { customers: 'CUS', suppliers: 'SUP', products: 'PRD' } as const;

export function useMasterCardPrint() {
  const { t } = useTranslation('masters');
  const session = useSessionQuery().data;
  const labels = usePrintTemplateLabels();
  const [card, setCard] = useState<{ entity: keyof typeof types; id: string; code: string }>();

  function canPrint(entity: ApiEntity): entity is keyof typeof types {
    return entity !== 'business-units' && hasSessionPermission(session, entity, 'view');
  }

  function action(entity: ApiEntity, id: string, code: string): RowAction | null {
    if (!canPrint(entity)) {
      return null;
    }

    return { label: t('printCard'), icon: <Printer />, onClick: () => setCard({ entity, id, code }) };
  }

  const preview = card && (
    <VoucherPdfModal
      isOpen
      title={labels.types[types[card.entity]] + ' · ' + card.code}
      filename={types[card.entity] + '-' + card.code.replace(/[^\p{L}\p{N}._-]+/gu, '-')}
      basePdfUrl={'/api/masters/' + card.entity + '/' + encodeURIComponent(card.id) + '/card.pdf'}
      documentType={types[card.entity]}
      onClose={() => setCard(undefined)}
    />
  );

  return { action, preview };
}
