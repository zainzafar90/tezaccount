import { Printer } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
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

  function button(entity: ApiEntity, id: string, code: string) {
    if (entity === 'business-units' || !hasSessionPermission(session, entity, 'view')) {
      return null;
    }

    const label = t('printCard') + ' ' + code;

    return (
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={() => setCard({ entity, id, code })}
        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-[var(--ui-fg-subtle)] transition-colors hover:bg-[var(--ui-bg-base-hover)] hover:text-[var(--ui-fg-base)]"
      >
        <Printer className="size-3.5" />
      </button>
    );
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

  return { button, preview };
}
