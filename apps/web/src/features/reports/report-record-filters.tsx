import { useTranslation } from 'react-i18next';
import { Input } from '../../components/ui/input';
import { Select, type SelectOption } from '../../components/ui/select';
import { ReportCheckbox, ReportMultiSelect } from './report-master-fields';
import type { RunReportPayload } from './reports.api';

type Values = Partial<RunReportPayload>;
type OnChange = (patch: Values) => void;
type DocValues = Pick<RunReportPayload, 'docType' | 'docTypes'>;

interface DocumentTypeProps {
  bills: boolean;
  multiple: boolean;
  values: DocValues;
  onChange: (patch: DocValues) => void;
}

interface BankProps {
  grouped: boolean;
  values: Values;
  options: SelectOption[];
  onChange: OnChange;
}

export function MemberReportFilters({ values, onChange }: { values: Values; onChange: OnChange }) {
  const { t } = useTranslation(['reports', 'sales']);

  return (
    <>
      <Input
        type="search" label={t('columns.name')} maxLength={180} value={values.memberName ?? ''}
        onChange={e => onChange({ memberName: e.target.value.trimStart() })}
      />
      <Select
        label={t('columns.fixed_sale_price')} value={values.salePriceMode ?? ''}
        onChange={v => onChange({ salePriceMode: v as Values['salePriceMode'] })}
        options={[
          { value: '', label: t('sales:invoices.filters.all') },
          { value: 'fixed', label: t('runner.fixedPrice') },
          { value: 'editable', label: t('runner.editablePrice') },
        ]}
      />
    </>
  );
}

export function ReportDocumentTypeFilter({ bills, multiple, values, onChange }: DocumentTypeProps) {
  const { t } = useTranslation(['reports', 'sales']);
  const label = t('runner.transactionType');
  const all = t('sales:invoices.filters.all');
  const options = [
    { value: bills ? 'VI' : 'SI', label: bills ? t('runner.bills') : t('sales:invoices.filters.invoices') },
    { value: bills ? 'VC' : 'SC', label: t('sales:invoices.filters.creditNotes') },
  ];

  if (multiple) {
    return (
      <ReportMultiSelect
        label={label} value={values.docTypes} allLabel={all} options={options}
        onChange={types => onChange({ docTypes: types as DocValues['docTypes'] })}
      />
    );
  }

  return (
    <Select
      label={label} value={values.docType ?? ''} options={[{ value: '', label: all }, ...options]}
      onChange={value => onChange({ docType: (value || undefined) as DocValues['docType'] })}
    />
  );
}

export function BankFilters({ grouped, values, options, onChange }: BankProps) {
  const { t } = useTranslation('reports');
  const accounts = (
    <ReportMultiSelect
      label={t('columns.bank_cash_account')} value={values.bankAccountIds} onChange={bankAccountIds => onChange({ bankAccountIds })}
      options={options} allLabel={t('runner.allBanks')}
    />
  );

  if (!grouped) {
    return accounts;
  }

  return (
    <>
      {accounts}
      <Select
        label={t('runner.groupBy')} value={values.bankGroup ?? 'account'}
        onChange={bankGroup => onChange({ bankGroup: bankGroup as Values['bankGroup'], bankDisplay: undefined })}
        options={[
          { value: 'account', label: t('columns.account') }, { value: 'bank', label: t('runner.datasets.bank') },
          { value: 'section', label: t('columns.section') },
        ]}
      />
      {values.bankGroup !== 'bank' && (
        <Select
          label={t('runner.bankDisplay')} value={values.bankDisplay ?? 'both'}
          onChange={bankDisplay => onChange({ bankDisplay: bankDisplay as Values['bankDisplay'] })}
          options={[
            { value: 'both', label: t('runner.codeName') }, { value: 'code', label: t('columns.code') },
            { value: 'name', label: t('columns.name') },
          ]}
        />
      )}
      <ReportCheckbox
        label={t('runner.includePending')} checked={Boolean(values.includePending)}
        className="flex items-center gap-2 text-sm text-ui-fg-base" onChange={includePending => onChange({ includePending })}
      />
    </>
  );
}
