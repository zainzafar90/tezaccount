import { useTranslation } from 'react-i18next';
import { ContainerSection } from '../../components/ui/container';
import { DatePicker } from '../../components/ui/date-picker';
import { Select } from '../../components/ui/select';
import type { BusinessUnitSummary } from '../khata/khata.types';
import { AccountingTabs } from './accounting-tabs';
import type { AccountingBasis } from './accounting.types';

export type AccountingView = 'ledger' | 'coa';

export interface AccountingToolbarProps {
  view: AccountingView;
  basis: AccountingBasis;
  fromDate: string;
  toDate: string;
  unitFilter: string;
  businessUnits: BusinessUnitSummary[];
  onView: (next: AccountingView) => void;
  onBasis: (next: AccountingBasis) => void;
  onFromDate: (next: string) => void;
  onToDate: (next: string) => void;
  onUnit: (next: string) => void;
}

export function AccountingToolbar({
  view,
  basis,
  fromDate,
  toDate,
  unitFilter,
  businessUnits,
  onView,
  onBasis,
  onFromDate,
  onToDate,
  onUnit,
}: AccountingToolbarProps) {
  const { t } = useTranslation('accounting');

  return (
    <ContainerSection className="flex flex-wrap items-center justify-between gap-3">
      <AccountingTabs
        ariaLabel={t('page.viewsAria')}
        active={view}
        onChange={onView}
        tabs={[
          { id: 'ledger', label: t('page.ledgerTab') },
          { id: 'coa', label: t('page.coaTab') },
        ]}
      />
      {view === 'ledger' && (
        <div className="flex flex-wrap items-center gap-2">
          <AccountingTabs
            ariaLabel={t('page.basisAria')}
            active={basis}
            onChange={onBasis}
            tabs={[
              { id: 'accrual', label: t('page.accrual') },
              { id: 'cash', label: t('page.cash') },
            ]}
          />
          <DatePicker
            compact
            ariaLabel={t('page.fromAria')}
            placeholder={t('page.fromPlaceholder')}
            value={fromDate}
            onChange={onFromDate}
            className="w-36"
          />
          <DatePicker
            compact
            ariaLabel={t('page.toAria')}
            placeholder={t('page.toPlaceholder')}
            value={toDate}
            onChange={onToDate}
            className="w-36"
          />
          <Select
            compact
            ariaLabel={t('page.divisionAria')}
            value={unitFilter}
            options={[
              { value: '', label: t('page.allDivisions') },
              ...businessUnits.map((unit) => ({ value: unit.id, label: t('page.divisionOnly', { name: unit.name }) })),
            ]}
            onChange={onUnit}
            className="min-w-36"
          />
        </div>
      )}
    </ContainerSection>
  );
}
