import { useState, type ChangeEvent, type FormEvent } from 'react';
import type { FiscalMode } from '@tezaccount/shared';
import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { toast } from 'sonner';
import { useCanDeliver } from '../../app/review-mode';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import { useOrganizationProfile, useUpdateOrganizationProfileMutation, type OrganizationProfileDto } from './settings.api';
import { apiErrorMessage } from '../../app/api-error-message';

type SettingsKey = ParseKeys<'settings'>;

const FISCAL_BADGE: Record<FiscalMode, { labelKey: SettingsKey; color: 'zinc' | 'amber' | 'emerald' }> = {
  off: { labelKey: 'company.fiscalBadge.off', color: 'zinc' },
  sandbox: { labelKey: 'company.fiscalBadge.sandbox', color: 'amber' },
  live: { labelKey: 'company.fiscalBadge.live', color: 'emerald' },
};

type TextKey = 'name' | 'legalName' | 'ntn' | 'stn' | 'phone' | 'email' | 'address' | 'fbrPosId';

function CompanyProfileForm({ profile }: { profile: OrganizationProfileDto }) {
  const { t } = useTranslation(['settings', 'common']);
  const updateMut = useUpdateOrganizationProfileMutation();
  const canDeliver = useCanDeliver();
  const [form, setForm] = useState({ ...profile, fiscalMode: canDeliver ? profile.fiscalMode : 'off' });
  const { fiscalMode } = form;

  function field(key: TextKey) {
    return { value: form[key], onChange: (e: ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value }) };
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    if (updateMut.isPending) {
      return;
    }

    try {
      await updateMut.mutateAsync({
        name: form.name.trim(),
        legalName: form.legalName.trim() || null,
        ntn: form.ntn.trim() || null,
        stn: form.stn.trim() || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        address: form.address.trim() || null,
        fiscalMode: canDeliver ? fiscalMode : 'off',
        fbrPosId: canDeliver ? form.fbrPosId.trim() || null : null,
      });
      toast.success(t('company.saved'));
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  const badge = FISCAL_BADGE[fiscalMode];

  return (
    <Container>
      <ContainerHeader title={t('company.title')} subtitle={t('company.subtitle')} badge={<Badge color={badge.color}>{t(badge.labelKey)}</Badge>} />
      <form onSubmit={(e) => void handleSubmit(e)} className="divide-y divide-ui-border-base">
        <ContainerSection className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Input label={t('company.displayName')} {...field('name')} required />
          <Input label={t('company.legalName')} {...field('legalName')} placeholder={t('company.legalNamePlaceholder')} />
          <Input label={t('common:fields.phone')} {...field('phone')} placeholder="+92-300-4112233" />
          <Input label="NTN" {...field('ntn')} placeholder="4123456-7" />
          <Input label={t('company.strn')} {...field('stn')} placeholder="3277876123456" />
          <Input label={t('company.email')} type="email" {...field('email')} placeholder="accounts@shop.pk" />
          <div className="sm:col-span-2">
            <Input label={t('company.address')} {...field('address')} placeholder={t('company.addressPlaceholder')} />
          </div>
          {canDeliver && <Select
            label={t('company.fiscalMode')}
            value={fiscalMode}
            options={[
              { value: 'off', label: t('company.fiscalOptions.off') },
              { value: 'sandbox', label: t('company.fiscalOptions.sandbox') },
              { value: 'live', label: t('company.fiscalOptions.live') },
            ]}
            onChange={(val) => setForm({ ...form, fiscalMode: val as FiscalMode })}
          />}
          {canDeliver && fiscalMode !== 'off' && (
            <Input label={t('company.posId')} {...field('fbrPosId')} placeholder="POS-LHR-8841" />
          )}
        </ContainerSection>
        <ContainerSection className="flex justify-end">
          <Button type="submit" variant="primary" size="sm" disabled={updateMut.isPending}>
            {updateMut.isPending ? t('common:states.saving') : t('company.save')}
          </Button>
        </ContainerSection>
      </form>
    </Container>
  );
}

export function CompanyProfileCard() {
  const { t } = useTranslation(['settings', 'common']);
  const profileQuery = useOrganizationProfile();

  if (profileQuery.isError) {
    return (
      <Container>
        <ContainerSection className="flex flex-wrap items-center justify-between gap-3 text-sm text-ui-fg-error">
          <span>{t('company.loadFailed', { message: apiErrorMessage(profileQuery.error) })}</span>
          <Button size="xs" onClick={() => void profileQuery.refetch()}>{t('common:actions.retry')}</Button>
        </ContainerSection>
      </Container>
    );
  }

  if (profileQuery.isPending || !profileQuery.data) {
    return (
      <Container>
        <ContainerSection className="text-sm text-ui-fg-muted">{t('company.loading')}</ContainerSection>
      </Container>
    );
  }

  return <CompanyProfileForm key={profileQuery.data.id} profile={profileQuery.data} />;
}
