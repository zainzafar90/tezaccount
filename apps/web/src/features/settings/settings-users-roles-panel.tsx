import { useState } from 'react';
import { Pencil, UserPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { useCanDeliver } from '../../app/review-mode';
import { Badge, StatusDot } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableHead, TableHeaderCell, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import type { GovernanceMemberDto } from '../governance/governance.api';
import { useGovernanceOverview } from '../governance/governance.queries';
import { useSessionQuery } from '../auth/auth.queries';
import { MemberAccessDrawer } from './member-access-drawer';
import { MemberLockLabel } from './member-access-sections';
import { RolePermissionsEditor } from './role-permissions-editor';

type SettingsKey = ParseKeys<'settings'>;

const CONTROL_FLAGS = [
  ['hideCostAndMargin', 'users.controls.costsHidden'],
  ['fixedSaleRate', 'users.controls.pricesLocked'],
  ['fixedDiscount', 'users.controls.discountsLocked'],
  ['restrictAboveCreditLimit', 'users.controls.strictCredit'],
] as const satisfies ReadonlyArray<readonly [keyof GovernanceMemberDto, SettingsKey]>;

function controlKeys(m: GovernanceMemberDto): SettingsKey[] {
  return CONTROL_FLAGS.filter(([flag]) => m[flag]).map(([, key]) => key);
}

interface TeamMembersCardProps {
  members: GovernanceMemberDto[];
  canManage: boolean;
  canInvite: boolean;
  onAdd: () => void;
  onEdit: (member: GovernanceMemberDto) => void;
}

function TeamMembersCard({ members, canManage, canInvite, onAdd, onEdit }: TeamMembersCardProps) {
  const { t } = useTranslation(['settings', 'common']);

  function controlsLabel(m: GovernanceMemberDto): string {
    const keys = controlKeys(m);

    return keys.length > 0 ? keys.map((k) => t(k)).join(' · ') : t('users.controls.full');
  }

  return (
    <Container>
      <ContainerHeader
        title={t('users.title', { count: members.length })}
        subtitle={t('users.subtitle')}
        actions={canManage && canInvite && (
          <Button size="sm" onClick={onAdd}>
            <UserPlus className="size-4" />
            <span>{t('users.add')}</span>
          </Button>
        )}
      />
      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="min-w-56">{t('users.columns.member')}</TableHeaderCell>
              <TableHeaderCell className="min-w-36">{t('users.columns.role')}</TableHeaderCell>
              <TableHeaderCell className="min-w-44">{t('users.columns.dateLock')}</TableHeaderCell>
              <TableHeaderCell className="min-w-44">{t('users.columns.billingPrivacy')}</TableHeaderCell>
              <TableHeaderCell className="w-28">{t('common:fields.status')}</TableHeaderCell>
              {canManage && <TableActionsHeaderCell />}
            </tr>
          </TableHead>
          <TableBody>
            {members.map((m) => (
              <TableRow key={m.policyId}>
                <TableCell className="max-w-64">
                  <p className="truncate font-medium text-ui-fg-base" title={m.name}>{m.name}</p>
                  <p className="truncate text-ui-fg-subtle" title={m.email}>{m.email}</p>
                </TableCell>
                <TableCell>
                  <Badge color={m.isOrgAdmin ? 'emerald' : 'zinc'}>{m.roleName}</Badge>
                </TableCell>
                <TableCell><MemberLockLabel lock={m} /></TableCell>
                <TableCell className="max-w-64 truncate" title={controlsLabel(m)}>{controlsLabel(m)}</TableCell>
                <TableCell>
                  <StatusDot color={m.status === 'active' ? 'emerald' : 'zinc'}>
                    {m.status === 'active' ? t('common:status.active') : t('users.suspended')}
                  </StatusDot>
                </TableCell>
                {canManage && (
                  <TableActionsCell>
                    <RowActionMenu groups={[[{ label: t('users.editAccess'), icon: <Pencil />, onClick: () => onEdit(m) }]]} />
                  </TableActionsCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Container>
  );
}

export function SettingsUsersRolesPanel() {
  const { t } = useTranslation('settings');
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
      <Container>
        <ContainerSection role="alert" className="text-sm text-ui-fg-subtle">{t('users.restricted')}</ContainerSection>
      </Container>
    );
  }

  const data = query.data;

  function openAdd() {
    setEditingMember(null);
    setDrawerOpen(true);
  }

  function openEdit(member: GovernanceMemberDto) {
    setEditingMember(member);
    setDrawerOpen(true);
  }

  return (
    <div className="flex flex-col gap-y-2">
      <TeamMembersCard members={data.members} canManage={isOrgAdmin} canInvite={canInvite} onAdd={openAdd} onEdit={openEdit} />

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
