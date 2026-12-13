import { useState } from 'react';
import { Pencil, ShieldCheck, UserPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { useCanDeliver } from '../../app/review-mode';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { StatusBadge } from '../../components/ui/status-badge';
import { TableContainer } from '../../components/ui/table-container';
import { useSessionQuery } from '../auth/auth.queries';
import type { GovernanceMemberDto } from '../governance/governance.api';
import { useGovernanceOverview } from '../governance/governance.queries';
import { MemberAccessDrawer } from './member-access-drawer';
import { MemberLockLabel } from './member-lock-label';
import { RolePermissionsEditor } from './role-permissions-editor';

type SettingsKey = ParseKeys<'settings'>;

function controlKeys(m: GovernanceMemberDto): SettingsKey[] {
  const keys: SettingsKey[] = [];

  if (m.hideCostAndMargin) {
    keys.push('users.controls.costsHidden');
  }

  if (m.fixedSaleRate) {
    keys.push('users.controls.pricesLocked');
  }

  if (m.fixedDiscount) {
    keys.push('users.controls.discountsLocked');
  }

  if (m.restrictAboveCreditLimit) {
    keys.push('users.controls.strictCredit');
  }

  return keys;
}

export function SettingsUsersRolesPanel() {
  const { t } = useTranslation(['settings', 'common']);
  const { data: session } = useSessionQuery();
  const query = useGovernanceOverview();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<GovernanceMemberDto | null>(null);
  const canInvite = useCanDeliver();
  const isOrgAdmin = Boolean(session?.isOrgAdmin || session?.actorRole === 'owner');

  if (query.isPending && !query.data) {
    return <PageSkeleton variant="table" label={t('users.loading')} />;
  }

  if (query.isError || !query.data) {
    return (
      <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 p-4 text-[13px] text-amber-800 dark:text-amber-200">
        {t('users.restricted')}
      </div>
    );
  }

  const data = query.data;

  function controlsLabel(m: GovernanceMemberDto): string {
    const keys = controlKeys(m);

    return keys.length > 0 ? keys.map((k) => t(k)).join(' · ') : t('users.controls.full');
  }

  function openAdd() {
    setEditingMember(null);
    setDrawerOpen(true);
  }

  function openEdit(member: GovernanceMemberDto) {
    setEditingMember(member);
    setDrawerOpen(true);
  }

  return (
    <div className="space-y-5">
      <div className="ui-card p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-emerald-600 dark:text-emerald-400" />
            <div>
              <h2 className="text-sm font-medium text-[var(--ui-fg-base)]">
                {t('users.title', { count: data.members.length })}
              </h2>
              <p className="text-xs text-[var(--ui-fg-muted)]">
                {t('users.subtitle')}
              </p>
            </div>
          </div>
          {isOrgAdmin && canInvite && (
            <Button size="sm" variant="primary" onClick={openAdd}>
              <UserPlus className="size-3.5" />
              <span>{t('users.add')}</span>
            </Button>
          )}
        </div>

        <TableContainer>
          <table className="w-full min-w-[900px] table-fixed text-start">
            <colgroup>
              <col style={{ width: '23%' }} />
              <col style={{ width: '16%' }} />
              <col style={{ width: '18%' }} />
              <col style={{ width: '23%' }} />
              <col style={{ width: '12%' }} />
              {isOrgAdmin && <col style={{ width: 64 }} />}
            </colgroup>
            <thead>
              <tr>
                <th className="px-3.5 py-2.5 text-start">{t('users.columns.member')}</th>
                <th className="px-3.5 py-2.5 text-start">{t('users.columns.role')}</th>
                <th className="px-3.5 py-2.5 text-start">{t('users.columns.dateLock')}</th>
                <th className="px-3.5 py-2.5 text-start">{t('users.columns.billingPrivacy')}</th>
                <th className="px-3.5 py-2.5 text-start">{t('common:fields.status')}</th>
                {isOrgAdmin && <th className="ui-actions px-3.5 py-2.5 text-end" aria-label={t('common:fields.actions')} />}
              </tr>
            </thead>
            <tbody>
              {data.members.map((m) => (
                <tr key={m.policyId}>
                  <td className="px-3.5 py-2">
                    <p className="truncate font-medium text-[var(--ui-fg-base)]" title={m.name}>{m.name}</p>
                    <p className="truncate text-xs text-[var(--ui-fg-muted)]" title={m.email}>{m.email}</p>
                  </td>
                  <td className="px-3.5 py-2">
                    <Badge color={m.isOrgAdmin ? 'emerald' : 'zinc'}>{m.roleName}</Badge>
                  </td>
                  <td className="font-mono-num truncate px-3.5 py-2 text-xs text-[var(--ui-fg-subtle)]">
                    <MemberLockLabel lock={m} />
                  </td>
                  <td className="truncate px-3.5 py-2 text-xs text-[var(--ui-fg-subtle)]" title={controlsLabel(m)}>
                    {controlsLabel(m)}
                  </td>
                  <td className="whitespace-nowrap px-3.5 py-2">
                    <StatusBadge status={m.status === 'active' ? 'active' : 'suspended'} />
                  </td>
                  {isOrgAdmin && (
                    <td className="whitespace-nowrap px-3.5 py-2 text-end">
                      <button
                        type="button"
                        aria-label={t('users.editAccess')}
                        title={t('users.editAccess')}
                        onClick={() => openEdit(m)}
                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-[var(--ui-fg-subtle)] transition-colors hover:bg-[var(--ui-bg-base-hover)] hover:text-[var(--ui-fg-base)]"
                      >
                        <Pencil className="size-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </TableContainer>
      </div>

      <RolePermissionsEditor data={data} canManage={isOrgAdmin} />

      <MemberAccessDrawer
        isOpen={drawerOpen && (canInvite || Boolean(editingMember))}
        editing={editingMember}
        roles={data.roles}
        today={data.today}
        onClose={() => setDrawerOpen(false)}
      />
    </div>
  );
}
