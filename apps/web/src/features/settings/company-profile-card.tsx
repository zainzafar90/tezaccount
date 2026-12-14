import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FiscalMode, UpdateOrganizationProfileInput } from '@tezaccount/shared';
import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { toast } from 'sonner';
import { queryKeys } from '../../app/query-keys';
import { useCanDeliver } from '../../app/review-mode';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import { fetchOrganizationProfile, patchOrganizationProfile, type OrganizationProfileDto } from './organization-profile.api';
import { apiErrorMessage } from '../../app/api-error-message';

type SettingsKey = ParseKeys<'settings'>;

const FISCAL_BADGE: Record<FiscalMode, { labelKey: SettingsKey; color: 'zinc' | 'amber' | 'emerald' }> = {
  off: { labelKey: 'company.fiscalBadge.off', color: 'zinc' },
  sandbox: { labelKey: 'company.fiscalBadge.sandbox', color: 'amber' },
  live: { labelKey: 'company.fiscalBadge.live', color: 'emerald' },
};

function CompanyProfileForm({ profile }: { profile: OrganizationProfileDto }) {
  const { t } = useTranslation(['settings', 'common']);
  const updateMut = useUpdateOrganizationProfileMutation();
  const canDeliver = useCanDeliver();
  const [name, setName] = useState(profile.name);
  const [legalName, setLegalName] = useState(profile.legalName);
  const [ntn, setNtn] = useState(profile.ntn);
  const [stn, setStn] = useState(profile.stn);
  const [phone, setPhone] = useState(profile.phone);
  const [email, setEmail] = useState(profile.email);
  const [address, setAddress] = useState(profile.address);
  const [fiscalMode, setFiscalMode] = useState<FiscalMode>(canDeliver ? profile.fiscalMode : 'off');
  const [fbrPosId, setFbrPosId] = useState(profile.fbrPosId);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    if (updateMut.isPending) {
      return;
    }

    try {
      await updateMut.mutateAsync({
        name: name.trim(),
        legalName: legalName.trim() || null,
        ntn: ntn.trim() || null,
        stn: stn.trim() || null,
        phone: phone.trim() || null,
        email: email.trim() || null,
        address: address.trim() || null,
        fiscalMode: canDeliver ? fiscalMode : 'off',
        fbrPosId: canDeliver ? fbrPosId.trim() || null : null,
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
          <Input label={t('company.displayName')} value={name} onChange={(e) => setName(e.target.value)} required />
          <Input label={t('company.legalName')} value={legalName} onChange={(e) => setLegalName(e.target.value)} placeholder={t('company.legalNamePlaceholder')} />
          <Input label={t('common:fields.phone')} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+92-300-4112233" />
          <Input label="NTN" value={ntn} onChange={(e) => setNtn(e.target.value)} placeholder="4123456-7" />
          <Input label={t('company.strn')} value={stn} onChange={(e) => setStn(e.target.value)} placeholder="3277876123456" />
          <Input label={t('company.email')} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="accounts@shop.pk" />
          <div className="sm:col-span-2">
            <Input label={t('company.address')} value={address} onChange={(e) => setAddress(e.target.value)} placeholder={t('company.addressPlaceholder')} />
          </div>
          {canDeliver && <Select
            label={t('company.fiscalMode')}
            value={fiscalMode}
            options={[
              { value: 'off', label: t('company.fiscalOptions.off') },
              { value: 'sandbox', label: t('company.fiscalOptions.sandbox') },
              { value: 'live', label: t('company.fiscalOptions.live') },
            ]}
            onChange={(val) => setFiscalMode(val as FiscalMode)}
          />}
          {canDeliver && fiscalMode !== 'off' && (
            <Input label={t('company.posId')} value={fbrPosId} onChange={(e) => setFbrPosId(e.target.value)} placeholder="POS-LHR-8841" />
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

export function useOrganizationProfile(enabled = true) {
  return useQuery({
    queryKey: queryKeys.orgProfile,
    queryFn: fetchOrganizationProfile,
    enabled,
  });
}

export function useUpdateOrganizationProfileMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: UpdateOrganizationProfileInput) => patchOrganizationProfile(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.orgProfile });
      void queryClient.invalidateQueries({ queryKey: queryKeys.session });
      void queryClient.invalidateQueries({ queryKey: queryKeys.khata });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboardRoot });
      void queryClient.invalidateQueries({ queryKey: queryKeys.taxOverview });
    },
  });
}
