import { MAX_PROJECT_BUDGETS, type AnalyticalMeasure, type AnalyticalPreset } from '@tezaccount/shared';
import { ReportMultiSelect } from './report-master-fields';
import { useTranslation } from 'react-i18next';
import { Select } from '../../components/ui/select';
import { useChartOfAccounts } from '../accounting/accounts.queries';
import { useFixedAssetsOverview } from '../fixed-assets/fixed-assets.queries';
import { useProjectsBudgetsOverview } from '../projects-budgets/projects-budgets.queries';
import type { RunReportPayload } from './reports.api';

type Values = Partial<RunReportPayload>;

interface Props {
  pivot?: AnalyticalPreset;
  values: Values;
  onChange: (patch: Values) => void;
}

export function ProjectFilter({ values, onChange }: Props) {
  const { t } = useTranslation(['reports', 'sales']);
  const { data } = useProjectsBudgetsOverview();

  return (
    <ReportMultiSelect
      label={t('runner.project')} value={values.projectIds} allLabel={t('sales:invoices.filters.all')}
      onChange={projectIds => onChange({ projectIds, projectId: undefined })}
      options={(data?.projects ?? []).map(p => ({ value: p.id, label: p.code + ' · ' + p.name }))}
    />
  );
}

export function NominalFilters({ pivot, values, onChange }: Props) {
  const { t } = useTranslation(['reports', 'sales']);
  const { data } = useChartOfAccounts();
  const all = t('sales:invoices.filters.all');
  const accounts = (data?.accounts ?? []).filter(a => {
    if (!pivot) {
      return true;
    }

    if (pivot.source === 'bank') {
      return a.isBankOrCash;
    }

    if (pivot.source === 'expenses') {
      return a.category === 'expense';
    }

    if (pivot.source === 'profit' || pivot.source === 'projectProfit') {
      return ['income', 'expense'].includes(a.category);
    }

    return !a.isBankOrCash || pivot.source === 'nominal';
  });
  const sectionIds = new Set(accounts.map(a => a.sectionId));
  const sections = (data?.sections ?? []).filter(s => sectionIds.has(s.id));
  const nominals = accounts.filter(a => !values.sectionIds || values.sectionIds.includes(a.sectionId));

  return (
    <>
      <ReportMultiSelect
        label={t('runner.section')} allLabel={all} value={values.sectionIds}
        onChange={sectionIds => onChange({ sectionIds, nominalIds: undefined })}
        options={sections.map(s => ({ value: s.id, label: s.code + ' · ' + s.name }))}
      />
      <ReportMultiSelect
        label={t('runner.nominal')} allLabel={all} value={values.nominalIds} onChange={nominalIds => onChange({ nominalIds })}
        options={nominals.map(n => ({ value: n.id, label: n.code + ' · ' + n.name }))}
      />
    </>
  );
}

export function AnalyticalFilters(props: Props & { pivot: AnalyticalPreset }) {
  const { t } = useTranslation('reports');
  const { pivot, values, onChange } = props;
  const first = values.measureOne ?? pivot.measures[0];
  const options = pivot.measures.map(value => ({ value, label: t(`measures.${value}`) }));
  const other = options.filter(o => o.value !== first);
  const paired = pivot.paired;
  const nominal = pivot.group === 'nominal' || pivot.group === 'partyNominal';

  return (
    <>
      {nominal && <NominalFilters {...props} />}
      {pivot.source === 'projectProfit' && <ProjectFilter {...props} />}
      <Select
        label={t('runner.measureOne')} value={first} options={paired ? options.slice(0, 1) : options}
        onChange={value => onChange({ measureOne: value as AnalyticalMeasure, measureTwo: undefined })}
      />
      <Select
        label={t('runner.measureTwo')} value={values.measureTwo ?? (paired ? pivot.measures[1] : '')}
        options={paired ? other : [{ value: '', label: t('runner.annualOnly') }, ...other]}
        onChange={value => onChange({ measureTwo: value as AnalyticalMeasure })}
      />
    </>
  );
}

export function AssetFilters({ values, onChange }: Props) {
  const { t } = useTranslation(['reports', 'sales']);
  const { data } = useFixedAssetsOverview();
  const groups = new Set([...(data?.assets ?? []), ...(data?.depreciationRuns ?? [])].map(a => a.category));
  const options = [...groups].flatMap(name => name ? [{ value: name, label: name }] : []);
  const all = t('sales:invoices.filters.all');

  return (
    <>
      <ReportMultiSelect
        label={t('runner.assetCategory')} value={values.assetCategories} allLabel={all}
        onChange={assetCategories => onChange({ assetCategories })} options={options}
      />
      <ReportMultiSelect
        label={t('columns.method')} value={values.depreciationMethods} allLabel={all}
        onChange={v => onChange({ depreciationMethods: v as Values['depreciationMethods'] })}
        options={[{ value: 'slm', label: t('values.method.slm') }, { value: 'wdv', label: t('values.method.wdv') }]}
      />
    </>
  );
}

export function ReportBudgetFilter({ variant, values, onChange }: Pick<Props, 'values' | 'onChange'> & { variant: string }) {
  const { t } = useTranslation('reports');
  const { data } = useProjectsBudgetsOverview();
  const byProject = variant === 'project_budget_comparative';
  const plannedOnly = variant === 'budget_variance' || variant === 'budget_profit_detail';
  const projectFilter = values.projectIds ?? (values.projectId ? [values.projectId] : []);
  const multiple = byProject && projectFilter.length === 0;
  const budgets = data?.budgets ?? [];
  const selected = new Set(values.budgetIds);
  const chosen = new Set(budgets.filter(b => selected.has(b.id)).map(b => b.projectId));
  const projects = new Map(data?.projects.map(p => [p.id, p.code + ' · ' + p.name]));
  const options = budgets
    .filter(b => !byProject || (b.projectId && (projectFilter.length === 0 || projectFilter.includes(b.projectId))))
    .filter(b => !multiple || selected.has(b.id) || (selected.size < MAX_PROJECT_BUDGETS && !chosen.has(b.projectId)))
    .map(b => {
      const name = multiple && b.projectId ? projects.get(b.projectId) : undefined;
      const label = [name, b.name, b.startDate + ' – ' + b.endDate].filter(Boolean).join(' · ');

      return { value: b.id, label };
    });

  if (multiple) {
    return (
      <div className="col-span-full space-y-2">
        <ReportMultiSelect
          label={t('columns.budget_name')} value={values.budgetIds} onChange={budgetIds => onChange({ budgetIds })}
          allLabel={t('runner.firstBudget')} options={options}
        />
        <p className="text-sm text-ui-fg-subtle">{t('runner.compareProjects', { limit: MAX_PROJECT_BUDGETS })}</p>
      </div>
    );
  }

  return (
    <div className="col-span-full grid gap-2 sm:grid-cols-2">
      <Select
        label={t('columns.budget_name')} value={values.budgetId ?? ''} onChange={budgetId => onChange({ budgetId })} searchable
        options={[{ value: '', label: t('runner.firstBudget') }, ...options]}
      />
      <p className="self-end text-sm text-ui-fg-subtle">
        {t('runner.actualPeriod')} {byProject && t('runner.projectBudget')} {plannedOnly && t('runner.plannedOnly')}
      </p>
    </div>
  );
}
