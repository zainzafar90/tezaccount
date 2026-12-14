import { useDocumentPrintLabels } from './document-print-button';
import { NamedPrintTemplates } from './named-print-templates';
import { ReportPrintDefaults, type ReportPrintDefaultsProps } from '../reports/report-print-controls';
import { useTranslation } from 'react-i18next';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { cn } from '../../components/ui/cn';
import { Select } from '../../components/ui/select';
import { Switch } from '../../components/ui/switch';
import type { SmartPreferencesDto } from './smart-settings.api';

interface SettingsSwitchRowProps {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  ariaLabel: string;
  disabled?: boolean;
  title?: string;
  onChange: (next: boolean) => void;
}

export function SettingsSwitchRow({ id, label, description, checked, ariaLabel, disabled = false, title, onChange }: SettingsSwitchRowProps) {
  return (
    <label
      htmlFor={id}
      title={title}
      className={cn(
        'flex items-center justify-between gap-4 px-4 py-3 transition-colors sm:px-6',
        disabled ? 'cursor-not-allowed' : 'cursor-pointer hover:bg-ui-bg-base-hover'
      )}
    >
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ui-fg-base">{label}</span>
        <span className="mt-0.5 block text-sm text-ui-fg-subtle">{description}</span>
      </span>
      <Switch id={id} checked={checked} disabled={disabled} ariaLabel={ariaLabel} onChange={onChange} />
    </label>
  );
}

export interface SettingsPrintDefaultsCardProps extends ReportPrintDefaultsProps {
  canEditAdminPolicy: boolean;
}

export function SettingsPrintDefaultsCard({ prefs, canEditAdminPolicy, onSave }: SettingsPrintDefaultsCardProps) {
  const { t } = useTranslation(['settings', 'ui']);
  const labels = useDocumentPrintLabels();
  const papers = [
    { value: 'a4', label: t('ui:voucher.a4') },
    { value: 'mini80mm', label: t('ui:voucher.thermal') },
  ];

  const switches = [
    {
      id: 'pref-warn-oversale', key: 'warnOnOversale', checked: Boolean(prefs.warnOnOversale), locked: false,
      label: t('features.defaults.warnOversale.label'), desc: t('features.defaults.warnOversale.desc'),
    },
    {
      id: 'pref-round-off-sales', key: 'roundOffSales', checked: Boolean(prefs.roundOffSales), locked: false,
      label: t('features.defaults.roundOff.label'), desc: t('features.defaults.roundOff.desc'),
    },
    {
      id: 'pref-allow-pos-credit', key: 'allowPosCreditSales', checked: prefs.allowPosCreditSales !== false, locked: !canEditAdminPolicy,
      label: t('features.defaults.allowPosCredit.label'), desc: t('features.defaults.allowPosCredit.desc'),
    },
  ] as const;

  return (
    <Container>
      <ContainerHeader title={t('features.defaults.title')} subtitle={t('features.defaults.subtitle')} />

      <ContainerSection>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Select
            label={t('features.defaults.invoiceTemplate')}
            value={prefs.defaultInvoiceTemplate}
            options={[
              { value: 'mini', label: t('features.defaults.templates.mini.label'), description: t('features.defaults.templates.mini.description') },
              { value: 'urdu', label: t('features.defaults.templates.urdu.label'), description: t('features.defaults.templates.urdu.description') },
              { value: 'a4_en', label: t('features.defaults.templates.a4En.label'), description: t('features.defaults.templates.a4En.description') },
            ]}
            onChange={(val) => onSave('defaultInvoiceTemplate', val as SmartPreferencesDto['defaultInvoiceTemplate'])}
          />
          <Select
            label={t('features.defaults.dateFormat')}
            value={prefs.dateFormat === 'dd/mm/yyyy' ? 'dd-mm-yyyy' : prefs.dateFormat}
            options={[
              { value: 'dd-mm-yyyy', label: t('features.defaults.dateFormats.ddmmyyyy') },
              { value: 'yyyy-mm-dd', label: t('features.defaults.dateFormats.yyyymmdd') },
            ]}
            onChange={(val) => onSave('dateFormat', val as SmartPreferencesDto['dateFormat'])}
          />
          {(['salesOrderTemplate', 'purchaseOrderTemplate', 'dispatchTemplate', 'journalTemplate'] as const).map(key => (
            <Select
              key={key}
              label={labels[key]}
              value={prefs[key] ?? 'a4'}
              options={papers}
              onChange={val => onSave(key, val === 'mini80mm' ? val : 'a4')}
            />
          ))}
          <div className="md:col-span-2">
            <Select
              label={t('features.defaults.zeroCreditLimit.label')}
              value={prefs.zeroCreditLimitPolicy ?? 'unlimited'}
              disabled={!canEditAdminPolicy}
              options={[
                {
                  value: 'unlimited',
                  label: t('features.defaults.zeroCreditLimit.unlimited.label'),
                  description: t('features.defaults.zeroCreditLimit.unlimited.description'),
                },
                {
                  value: 'block_credit',
                  label: t('features.defaults.zeroCreditLimit.blockCredit.label'),
                  description: t('features.defaults.zeroCreditLimit.blockCredit.description'),
                },
              ]}
              onChange={(val) => onSave('zeroCreditLimitPolicy', val as SmartPreferencesDto['zeroCreditLimitPolicy'])}
            />
            {!canEditAdminPolicy && (
              <p className="mt-1.5 text-sm text-ui-fg-subtle">
                {t('features.defaults.zeroCreditLimit.ownerOnlyHint')}
              </p>
            )}
          </div>
        </div>
        <ReportPrintDefaults prefs={prefs} onSave={onSave} />
      </ContainerSection>

      <NamedPrintTemplates templates={prefs.printTemplates ?? []} />
      <div className="divide-y divide-ui-border-base">
        {switches.map(({ id, key, checked, locked, label, desc }) => (
          <SettingsSwitchRow
            key={id}
            id={id}
            label={label}
            description={desc}
            checked={checked}
            disabled={locked}
            ariaLabel={t('features.toggleAria', { name: label })}
            onChange={(next) => onSave(key, next)}
          />
        ))}
      </div>
    </Container>
  );
}
