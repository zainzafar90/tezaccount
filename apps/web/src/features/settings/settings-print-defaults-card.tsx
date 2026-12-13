import { useTranslation } from 'react-i18next';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { Select } from '../../components/ui/select';
import { ReportPrintDefaults } from '../reports/report-print-controls';
import { useDocumentPrintLabels } from './document-print-labels';
import { NamedPrintTemplates } from './named-print-templates';
import { SettingsSwitchRow } from './settings-switch-row';
import type { SmartPreferencesDto } from './smart-settings.api';

export interface SettingsPrintDefaultsCardProps {
  prefs: SmartPreferencesDto;
  canEditAdminPolicy: boolean;
  onSave: <K extends keyof SmartPreferencesDto>(key: K, value: SmartPreferencesDto[K]) => void;
}

export function SettingsPrintDefaultsCard({ prefs, canEditAdminPolicy, onSave }: SettingsPrintDefaultsCardProps) {
  const { t } = useTranslation(['settings', 'ui']);
  const labels = useDocumentPrintLabels();
  const papers = [
    { value: 'a4', label: t('ui:voucher.a4') },
    { value: 'mini80mm', label: t('ui:voucher.thermal') },
  ];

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
          {(['salesOrderTemplate', 'purchaseOrderTemplate', 'dispatchTemplate', 'journalTemplate'] as const).map((key) => (
            <Select
              key={key}
              label={labels[key]}
              value={prefs[key] ?? 'a4'}
              options={papers}
              onChange={(val) => onSave(key, val === 'mini80mm' ? val : 'a4')}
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
              <p className="mt-1.5 text-xs text-[var(--ui-fg-muted)]">
                {t('features.defaults.zeroCreditLimit.ownerOnlyHint')}
              </p>
            )}
          </div>
        </div>

        <NamedPrintTemplates templates={prefs.printTemplates ?? []} />
        <ReportPrintDefaults prefs={prefs} onSave={onSave} />
      </ContainerSection>

      <div className="divide-y divide-[var(--ui-border-base)]">
        <SettingsSwitchRow
          id="pref-warn-oversale"
          label={t('features.defaults.warnOversale.label')}
          description={t('features.defaults.warnOversale.desc')}
          checked={Boolean(prefs.warnOnOversale)}
          ariaLabel={t('features.toggleAria', { name: t('features.defaults.warnOversale.label') })}
          onChange={(next) => onSave('warnOnOversale', next)}
        />
        <SettingsSwitchRow
          id="pref-round-off-sales"
          label={t('features.defaults.roundOff.label')}
          description={t('features.defaults.roundOff.desc')}
          checked={Boolean(prefs.roundOffSales)}
          ariaLabel={t('features.toggleAria', { name: t('features.defaults.roundOff.label') })}
          onChange={(next) => onSave('roundOffSales', next)}
        />
        <SettingsSwitchRow
          id="pref-allow-pos-credit"
          label={t('features.defaults.allowPosCredit.label')}
          description={t('features.defaults.allowPosCredit.desc')}
          checked={prefs.allowPosCreditSales !== false}
          disabled={!canEditAdminPolicy}
          ariaLabel={t('features.toggleAria', { name: t('features.defaults.allowPosCredit.label') })}
          onChange={(next) => onSave('allowPosCreditSales', next)}
        />
      </div>
    </Container>
  );
}
