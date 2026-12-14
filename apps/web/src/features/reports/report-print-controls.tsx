import { REPORT_PRINT_PRESETS, reportPaperKey, reportPaperSchema, type ReportPaper } from '@tezaccount/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Select } from '../../components/ui/select';
import type { SmartPreferencesDto } from '../settings/smart-settings.api';
import { useSmartSettings } from '../settings/smart-settings.queries';

export interface ReportPrintDefaultsProps {
  prefs: SmartPreferencesDto;
  onSave: <K extends keyof SmartPreferencesDto>(key: K, value: SmartPreferencesDto[K]) => void;
}

interface PaperSelectProps {
  label: string;
  value?: ReportPaper;
  onChange: (value: ReportPaper) => void;
}

function PaperSelect({ label, value, onChange }: PaperSelectProps) {
  const { t } = useTranslation('settings');
  const options = reportPaperSchema.options.map(paper => ({
    value: paper, label: t(`features.defaults.reportPaper.${paper}`),
  }));

  return (
    <Select
      label={label} value={value ?? 'auto'} options={options}
      onChange={paper => onChange(reportPaperSchema.parse(paper))}
    />
  );
}

export function ReportPrintDefaults({ prefs, onSave }: ReportPrintDefaultsProps) {
  const { t } = useTranslation(['settings', 'reports']);

  return (
    <fieldset className="mt-5 grid gap-4 sm:grid-cols-2">
      <legend className="mb-3 text-sm font-semibold text-ui-fg-base">
        {t('features.defaults.reportPaper.title')}
      </legend>
      {REPORT_PRINT_PRESETS.map(({ key, variant }) => (
        <PaperSelect
          key={key} label={t(`reports:presets.${variant}`)} value={prefs[key]}
          onChange={paper => onSave(key, paper)}
        />
      ))}
    </fieldset>
  );
}

export function useReportPaper(variant: string) {
  const { t } = useTranslation('settings');
  const key = reportPaperKey(variant);
  const settings = useSmartSettings(Boolean(key));
  const [overrides, setOverrides] = useState<Record<string, ReportPaper>>({});
  const paper = key ? overrides[key] : undefined;
  const control = key && (
    <PaperSelect
      label={t('features.defaults.reportPaper.label')} value={paper ?? settings.data?.preferences[key]}
      onChange={next => setOverrides(current => ({ ...current, [key]: next }))}
    />
  );

  return { control, paper };
}
