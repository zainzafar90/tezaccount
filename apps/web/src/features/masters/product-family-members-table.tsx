import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Button } from '../../components/ui/button';
import { StatusBadge } from '../../components/ui/status-badge';
import type { ProductFamilyDto } from './product-families.queries';

export interface ProductFamilyMembersTableProps {
  family: ProductFamilyDto;
  canManage: boolean;
  isPending: boolean;
  onDetach: (productId: string) => void;
}

export function ProductFamilyMembersTable({ family, canManage, isPending, onDetach }: ProductFamilyMembersTableProps) {
  const { t } = useTranslation(['masters', 'common']);
  const { currencyPrefix } = useLocale();

  return (
    <div className="max-h-64 overflow-auto rounded-lg border border-ui-border-base">
      <table className="w-full text-start text-xs">
        <thead className="sticky top-0 bg-ui-bg-subtle text-ui-fg-subtle">
          <tr>
            <th className="px-2.5 py-2 text-start">{t('common:fields.code')}</th>
            <th className="px-2.5 py-2 text-start">{t('masters:families.colOptions')}</th>
            <th className="px-2.5 py-2 text-end">{t('masters:table.salePrice')}</th>
            <th className="px-2.5 py-2 text-end">{t('masters:table.qtyOnHand')}</th>
            <th className="px-2.5 py-2 text-start">{t('common:fields.status')}</th>
            {canManage && <th className="px-2.5 py-2 text-end" />}
          </tr>
        </thead>
        <tbody className="divide-y divide-ui-border-base bg-ui-bg-base">
          {family.members.map((m) => (
            <tr key={m.id}>
              <td className="px-2.5 py-2 font-mono-num text-ui-fg-subtle">{m.code}</td>
              <td className="px-2.5 py-2 font-medium text-ui-fg-base">
                {family.options.map((o) => m.optionValues[o.name]).filter(Boolean).join(' / ')}
              </td>
              <td className="px-2.5 py-2 text-end font-mono-num text-ui-fg-base">{formatDisplayCurrency(m.salePrice, currencyPrefix)}</td>
              <td className="px-2.5 py-2 text-end font-mono-num text-ui-fg-base">{m.stockOnHand}</td>
              <td className="px-2.5 py-2"><StatusBadge status={m.status} /></td>
              {canManage && (
                <td className="px-2.5 py-2 text-end">
                  <Button size="xs" variant="ghost" disabled={isPending} onClick={() => onDetach(m.id)}>
                    {t('masters:families.detach')}
                  </Button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
