import { Printer } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { VoucherPdfModal } from '../../components/ui/voucher-pdf-modal';
import { canViewPurchaseAmounts, hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { usePrintTemplateLabels } from '../settings/print-template-labels';

const documents = {
  FA: { path: 'fixed-assets', view: 'asset_register', print: 'asset_reports' },
  LC: { path: 'manufacturing/lcs', view: 'lc_register', print: 'lc_register' },
  LND: { path: 'manufacturing/landed-costs', view: 'landed_cost_vouchers', print: 'landed_cost_vouchers' },
};

type Kind = keyof typeof documents;

export function useOperationPrint(hidden = false) {
  const { t } = useTranslation('common');
  const { data: session } = useSessionQuery();
  const labels = usePrintTemplateLabels();
  const [target, setTarget] = useState<{ kind: Kind; id: string; number: string; org?: string; user?: string }>();
  const org = session?.organization?.id;
  const user = session?.user.id;

  function allowed(kind: Kind) {
    const { view, print } = documents[kind];

    return !hidden && canViewPurchaseAmounts(session)
      && hasSessionPermission(session, view, 'view') && hasSessionPermission(session, print, 'print');
  }

  function button(kind: Kind, id: string, number: string) {
    const label = t('actions.print') + ' ' + number;

    return allowed(kind) && (
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={() => setTarget({ kind, id, number, org, user })}
        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-[var(--ui-fg-subtle)] transition-colors hover:bg-[var(--ui-bg-base-hover)] hover:text-[var(--ui-fg-base)]"
      >
        <Printer className="size-3.5" />
      </button>
    );
  }

  const preview = target && org === target.org && user === target.user && allowed(target.kind) && (
    <VoucherPdfModal isOpen title={labels.types[target.kind] + ' · ' + target.number}
      filename={target.kind + '-' + target.number.replace(/[^\p{L}\p{N}._-]+/gu, '-')}
      basePdfUrl={'/api/' + documents[target.kind].path + '/' + target.id + '/pdf'}
      documentType={target.kind} onClose={() => setTarget(undefined)} />
  );

  return { button, preview };
}
