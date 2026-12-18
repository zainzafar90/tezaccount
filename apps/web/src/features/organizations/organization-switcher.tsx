import { useState, type FormEvent } from 'react';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronsUpDown, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { requestJson } from '../../app/http-client';
import { useReviewMode } from '../../app/review-mode';
import { BrandMark } from '../../components/ui/brand-mark';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { resetSessionScopedCache, useOnboardOrgMutation, useSessionQuery } from '../auth/auth.queries';

interface AccessibleOrganizationDto {
  id: string;
  name: string;
  baseCurrency: string;
  roleName: string;
  isActive: boolean;
}

export interface OrganizationSwitcherProps {
  orgName: string;
  subtitle?: string | null;
  compact?: boolean;
  iconOnly?: boolean;
  onSwitched?: () => void;
}

export function OrganizationSwitcher({ orgName, subtitle, compact = false, iconOnly = false, onSwitched }: OrganizationSwitcherProps) {
  const review = useReviewMode();
  const { t } = useTranslation(['nav', 'common']);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const qc = useQueryClient();
  const { data: session } = useSessionQuery();
  const canLoadOrgs = Boolean(session?.authenticated && session.hasOrganization);
  const orgsQuery = useQuery({
    queryKey: ['session-organizations'] as const,
    queryFn: () => requestJson<{ organizations: AccessibleOrganizationDto[] }>('/api/session/organizations'),
    enabled: canLoadOrgs,
    staleTime: 60_000,
  });
  const switchMut = useMutation({
    mutationFn: (organizationId: string) => requestJson<{ ok: boolean }>('/api/session/active-organization', {
      method: 'POST', body: JSON.stringify({ organizationId }),
    }),
    onSuccess: () => {
      resetSessionScopedCache(qc);
    },
  });
  const onboardMut = useOnboardOrgMutation();

  const orgs = orgsQuery.data?.organizations ?? [];

  async function handleSwitch(orgId: string, targetName: string) {
    try {
      await switchMut.mutateAsync(orgId);
      toast.success(t('orgs.switched', { name: targetName }));
      onSwitched?.();
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  async function handleCreateOrg(e: FormEvent) {
    e.preventDefault();

    if (newName.trim().length < 2) {
      return;
    }

    try {
      const res = await onboardMut.mutateAsync({ name: newName.trim() });

      setCreateOpen(false);
      setNewName('');
      toast.success(t('orgs.created', { name: res.organization.name }));
      onSwitched?.();
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  return (
    <>
      <Menu as="div" className="relative w-full min-w-0">
        <MenuButton className="flex w-full cursor-pointer items-center gap-2 rounded-md p-1 text-start outline-none transition-colors hover:bg-ui-bg-subtle-hover focus-visible:shadow-borders-focus data-open:bg-ui-bg-subtle-hover">
          {!compact && <BrandMark className="size-7 shrink-0 rounded-md shadow-borders-base" />}
          <div className={`min-w-0 flex-1 transition-opacity duration-150 motion-reduce:transition-none ${iconOnly ? 'opacity-0' : ''}`}>
            <p className="truncate text-sm font-medium text-ui-fg-base" title={orgName}>{orgName}</p>
            {subtitle && <p className="truncate text-xs text-ui-fg-muted">{subtitle}</p>}
          </div>
          <ChevronsUpDown className="size-3.5 shrink-0 text-ui-fg-muted" />
        </MenuButton>

        <MenuItems anchor="bottom start" className="z-50 mt-1 w-64 rounded-lg bg-ui-bg-base p-1 shadow-elevation-flyout focus:outline-none">
          <p className="px-2 py-1.5 text-xs font-medium text-ui-fg-muted">{t('orgs.heading')}</p>
          {orgs.map((org) => (
            <MenuItem key={org.id}>
              <button
                type="button"
                disabled={switchMut.isPending || org.isActive}
                onClick={() => void handleSwitch(org.id, org.name)}
                className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-start text-sm text-ui-fg-base data-focus:bg-ui-tag-neutral-bg disabled:opacity-90"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{org.name}</p>
                  <p className="truncate text-xs text-ui-fg-muted">{org.roleName} · {org.baseCurrency}</p>
                </div>
                {org.isActive && <Check className="size-4 shrink-0 text-ui-fg-interactive" />}
              </button>
            </MenuItem>
          ))}

          <div className="-mx-1 my-1 h-px bg-ui-border-base" />

          <MenuItem>
            <button
              type="button"
              disabled={review} onClick={() => setCreateOpen(true)}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm text-ui-fg-base data-focus:bg-ui-tag-neutral-bg [&_svg]:text-ui-fg-subtle"
            >
              <Plus className="size-4" />
              <span>{t('orgs.createNew')}</span>
            </button>
          </MenuItem>
        </MenuItems>
      </Menu>

      <SheetDialog isOpen={!review && createOpen} onClose={() => setCreateOpen(false)} title={t('orgs.modalTitle')} size="md">
        <form onSubmit={(e) => void handleCreateOrg(e)} className="space-y-4">
          <Input label={t('orgs.nameLabel')} placeholder={t('orgs.namePlaceholder')} value={newName} required onChange={(e) => setNewName(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setCreateOpen(false)}>{t('common:actions.cancel')}</Button>
            <Button type="submit" size="sm" variant="primary" disabled={onboardMut.isPending}>
              {onboardMut.isPending ? t('common:states.saving') : t('orgs.createSubmit')}
            </Button>
          </div>
        </form>
      </SheetDialog>
    </>
  );
}
