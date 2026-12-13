import { Pencil, UserPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { Badge, StatusDot } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader } from '../../components/ui/container';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableHead, TableHeaderCell, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { GovernanceMemberDto } from '../governance/governance.api';
import { MemberLockLabel } from './member-lock-label';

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

export interface TeamMembersCardProps {
  members: GovernanceMemberDto[];
  canManage: boolean;
  canInvite: boolean;
  onAdd: () => void;
  onEdit: (member: GovernanceMemberDto) => void;
}

export function TeamMembersCard({ members, canManage, canInvite, onAdd, onEdit }: TeamMembersCardProps) {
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
