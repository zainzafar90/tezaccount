import { useTranslation } from 'react-i18next';
import { cn } from '../../components/ui/cn';
import { ContainerSection } from '../../components/ui/container';
import { DatePicker } from '../../components/ui/date-picker';
import { Select } from '../../components/ui/select';
import type { BusinessUnitSummary } from '../khata/khata.types';
import type { AccountingBasis } from './accounting.types';

export type AccountingView = 'ledger' | 'coa';

interface AccountingTabsProps<T extends string> {
  tabs: ReadonlyArray<{ id: T; label: string }>;
  active: T;
  ariaLabel: string;
  onChange: (next: T) => void;
}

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

const TAB_CLASSES =
  'inline-flex shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full border border-transparent px-2.5 py-1 text-sm font-medium text-ui-fg-subtle outline-none transition-colors hover:text-ui-fg-base focus-visible:shadow-borders-focus';

const ACTIVE_CLASSES = 'bg-ui-bg-base text-ui-fg-base shadow-elevation-card-rest';

export function AccountingTabs<T extends string>({ tabs, active, ariaLabel, onChange }: AccountingTabsProps<T>) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="flex max-w-full items-center gap-1 overflow-x-auto px-0.5 py-0.5">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={tab.id === active}
          onClick={() => onChange(tab.id)}
          className={cn(TAB_CLASSES, tab.id === active && ACTIVE_CLASSES)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export function AccountingToolbar(props: AccountingToolbarProps) {
  const { view, basis, fromDate, toDate, unitFilter, businessUnits } = props;
  const { t } = useTranslation('accounting');

  return (
    <ContainerSection className="flex flex-wrap items-center justify-between gap-3">
      <AccountingTabs
        ariaLabel={t('page.viewsAria')}
        active={view}
        onChange={props.onView}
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
            onChange={props.onBasis}
            tabs={[
              { id: 'accrual', label: t('page.accrual') },
              { id: 'cash', label: t('page.cash') },
            ]}
          />
          <DatePicker compact ariaLabel={t('page.fromAria')} placeholder={t('page.fromPlaceholder')} value={fromDate} onChange={props.onFromDate} className="w-36" />
          <DatePicker compact ariaLabel={t('page.toAria')} placeholder={t('page.toPlaceholder')} value={toDate} onChange={props.onToDate} className="w-36" />
          <Select
            compact
            ariaLabel={t('page.divisionAria')}
            value={unitFilter}
            options={[
              { value: '', label: t('page.allDivisions') },
              ...businessUnits.map((unit) => ({ value: unit.id, label: t('page.divisionOnly', { name: unit.name }) })),
            ]}
            onChange={props.onUnit}
            className="min-w-36"
          />
        </div>
      )}
    </ContainerSection>
  );
}
