import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCanDeliver } from '../../app/review-mode';
import { Container, ContainerSection } from '../../components/ui/container';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import type { GovernanceMemberDto } from '../governance/governance.api';
import { useGovernanceOverview } from '../governance/governance.queries';
import { useSessionQuery } from '../auth/auth.queries';
import { MemberAccessDrawer } from './member-access-drawer';
import { RolePermissionsEditor } from './role-permissions-editor';
import { TeamMembersCard } from './team-members-card';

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
