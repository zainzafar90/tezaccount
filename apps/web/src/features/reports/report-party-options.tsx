import { statementDirections, type reportFilters } from '@tezaccount/shared';
import { useTranslation } from 'react-i18next';
import { Select } from '../../components/ui/select';
import { canViewPurchaseAmounts, hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { ReportCheckbox } from './report-master-fields';
import type { RunReportPayload } from './reports.api';

type Values = Partial<RunReportPayload>;

const VARIANCE_KEYS = ['excludeZero', 'zeroOutstanding', 'varianceDetail', 'laterPayments'] as const;

interface Props {
  fields: ReturnType<typeof reportFilters>;
  values: Values;
  onChange: (patch: Values) => void;
}

export function ReportPartyOptions({ fields, values, onChange }: Props) {
  const { t } = useTranslation('reports');
  const varianceOptions = {
    excludeZero: t('runner.variance.excludeZero'),
    zeroOutstanding: t('runner.variance.zeroOutstanding'),
    varianceDetail: t('runner.variance.varianceDetail'),
    laterPayments: t('runner.variance.laterPayments'),
  };
  const { data: session } = useSessionQuery();
  const { incoming, outgoing } = statementDirections(fields.variant, values.accountRole);
  const canShow = (!incoming || hasSessionPermission(session, 'pdc_receivable', 'view')) &&
    (!outgoing || (hasSessionPermission(session, 'pdc_payable', 'view') && canViewPurchaseAmounts(session)));

  function selectRole(role: string) {
    onChange({
      accountRole: role as Values['accountRole'], includePdc: undefined,
      customerIds: role === 'supplier' ? undefined : values.customerIds,
      supplierIds: role === 'customer' ? undefined : values.supplierIds,
    });
  }

  return (
    <>
      {fields.combined && (
        <Select
          label={t('runner.accountRole')} value={values.accountRole ?? ''} onChange={selectRole}
          options={[
            { value: '', label: t('runner.linkedParties') },
            { value: 'customer', label: t('columns.customer') },
            { value: 'supplier', label: t('columns.supplier') },
          ]}
        />
      )}
      {fields.partyActivity && (
        <Select
          label={t('runner.activityRows')} value={values.activityRows ?? ''}
          onChange={v => onChange({ activityRows: v as Values['activityRows'] })}
          options={[
            { value: '', label: t('runner.allParties') },
            { value: 'moving', label: t('runner.withMovement') },
            { value: 'nonzero', label: t('runner.nonzeroClosing') },
          ]}
        />
      )}
      {fields.variance && (
        <>
          {VARIANCE_KEYS.map(key =>
            key !== 'laterPayments' || fields.variant === 'customers_variance_recovery' ? (
              <ReportCheckbox
                key={key} label={varianceOptions[key]} checked={Boolean(values[key])}
                className="flex min-h-11 items-center gap-2 text-sm" onChange={checked => onChange({ [key]: checked })}
              />
            ) : null
          )}
          <p className="col-span-full text-xs text-ui-fg-subtle">
            {t('runner.variance.scope')}{' '}
            {fields.variant === 'customers_variance' && t('runner.variance.summary')}
            {fields.variant === 'customers_variance_recovery' && t('runner.variance.recovery')}
            {fields.variant === 'customers_variance_period' && t('runner.variance.period')}
          </p>
        </>
      )}
      {fields.excludeZero && !fields.variance && (
        <ReportCheckbox
          label={fields.fieldSummary ? t('runner.excludeNetZero') : t('runner.excludeZero')}
          checked={Boolean(values.excludeZero)} onChange={excludeZero => onChange({ excludeZero })}
        />
      )}
      {fields.includePdc && (canShow || values.includePdc) && (
        <ReportCheckbox label={t('runner.includePdc')} checked={Boolean(values.includePdc)} onChange={includePdc => onChange({ includePdc })} />
      )}
      {values.includePdc && <p className="col-span-full text-xs text-ui-fg-subtle">{t('runner.pdcHint')}</p>}
    </>
  );
}
