import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { StatusDot } from '../../components/ui/badge';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { useSessionQuery } from '../auth/auth.queries';
import { SettingsPrintDefaultsCard } from './settings-print-defaults-card';
import { SettingsSwitchRow } from './settings-switch-row';
import type { SmartModulesDto, SmartPreferencesDto } from './smart-settings.api';
import { useSmartSettings, useUpdateSmartSettingsMutation } from './smart-settings.queries';

const MODULE_KEYS: Array<keyof SmartModulesDto> = [
  'workforce',
  'priceLists',
  'chequePrinting',
  'pos',
  'projects',
  'manufacturing',
  'fixedAssets',
  'fx',
  'quotations',
  'orders',
  'purchaseOrders',
  'pdc',
  'divisions',
  'warranty',
];

export function SettingsFeaturesPanel() {
  const { t } = useTranslation(['settings', 'common']);
  const { data, isPending } = useSmartSettings();
  const session = useSessionQuery().data;
  const updateMut = useUpdateSmartSettingsMutation();
  const modules = data?.modules;
  const prefs = data?.preferences;
  const canEditAdminPolicy = session?.actorRole === 'owner' || Boolean(session?.isOrgAdmin);

  function toggleModule(key: keyof SmartModulesDto, next: boolean) {
    if (!modules) {
      return;
    }

    updateMut.mutate(
      { modules: { [key]: next } },
      {
        onError: (err) => toast.error(apiErrorMessage(err)),
      }
    );
  }

  function savePreference<K extends keyof SmartPreferencesDto>(key: K, value: SmartPreferencesDto[K]) {
    updateMut.mutate(
      { preferences: { [key]: value } },
      {
        onError: (err) => toast.error(apiErrorMessage(err)),
      }
    );
  }

  if (isPending || !modules || !prefs) {
    return (
      <Container>
        <ContainerSection className="text-sm text-[var(--ui-fg-muted)]">
          {t('features.loading')}
        </ContainerSection>
      </Container>
    );
  }

  return (
    <div className="space-y-4">
      <Container>
        <ContainerHeader
          title={t('features.modules.title')}
          subtitle={t('features.modules.subtitle')}
          actions={
            <StatusDot color={updateMut.isPending ? 'amber' : 'emerald'}>
              {updateMut.isPending ? t('common:states.saving') : t('features.modules.synced')}
            </StatusDot>
          }
        />

        <div className="divide-y divide-[var(--ui-border-base)]">
          {MODULE_KEYS.map((key) => {
            const label = t(`features.items.${key}.label`);
            const desc = t(`features.items.${key}.desc`);

            return (
              <SettingsSwitchRow
                key={key}
                id={`module-switch-${key}`}
                label={label}
                description={desc}
                title={`${desc} (${t(`features.items.${key}.hint`)})`}
                checked={Boolean(modules[key])}
                ariaLabel={t('features.toggleAria', { name: label })}
                onChange={(next) => toggleModule(key, next)}
              />
            );
          })}
        </div>
      </Container>

      <SettingsPrintDefaultsCard prefs={prefs} canEditAdminPolicy={canEditAdminPolicy} onSave={savePreference} />
    </div>
  );
}
