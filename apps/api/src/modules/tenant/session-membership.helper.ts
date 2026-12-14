import { and, asc, eq } from 'drizzle-orm';
import {
  organizations,
  orgMemberPolicies,
  rolePermissions,
  roles,
  type TezAccountDb,
} from '@tezaccount/db';
import { getDefaultRolePermissions } from '@tezaccount/shared';
import { mapRoleCapabilities } from '../../infra/tenant-role-mapping.js';
import type { ActorRole } from '../../infra/tenant-types.js';
import { selectableOrganization, sessionMembership, switchSessionOrganization } from './session-organization-access.js';

export interface ResolvedTenantMembership {
  organization: typeof organizations.$inferSelect;
  membership: typeof orgMemberPolicies.$inferSelect;
  roleName: string;
  actorRole: ActorRole;
  canOverrideWarranty: boolean;
  canOverridePrice: boolean;
  canViewCost: boolean;
  permissions: Record<string, string[]>;
}

async function activeOrganization(
  adminDb: TezAccountDb,
  userId: string,
  requestedOrgId?: string | null,
  sessionId?: string | null
) {
  const fields = { membership: orgMemberPolicies, organization: organizations };
  const member = and(eq(orgMemberPolicies.organizationId, organizations.id), sessionMembership(userId));

  if (requestedOrgId) {
    const [target] = await adminDb.select(fields)
      .from(organizations).leftJoin(orgMemberPolicies, member)
      .where(eq(organizations.id, requestedOrgId));

    if (target?.membership) {
      return { organization: target.organization, membership: target.membership };
    }

    if (target?.organization.migrationHold) {
      return null;
    }
  }

  const [fallback] = await adminDb.select(fields)
    .from(organizations).innerJoin(orgMemberPolicies, member)
    .where(selectableOrganization)
    .orderBy(asc(organizations.migrationHold), asc(orgMemberPolicies.createdAt), asc(orgMemberPolicies.id))
    .limit(1);

  if (fallback && sessionId) {
    await switchSessionOrganization(adminDb, userId, sessionId, fallback.organization.id);
  }

  return fallback;
}

export async function resolveActiveMembershipTx(
  adminDb: TezAccountDb,
  userId: string,
  requestedOrgId?: string | null,
  sessionId?: string | null
): Promise<ResolvedTenantMembership | null> {
  const resolved = await activeOrganization(adminDb, userId, requestedOrgId, sessionId);

  if (!resolved) {
    return null;
  }

  const { membership, organization } = resolved;
  const [[roleRow], permRows] = await Promise.all([
    adminDb
      .select({ name: roles.name, isSystemTemplate: roles.isSystemTemplate })
      .from(roles)
      .where(and(eq(roles.id, membership.roleId), eq(roles.organizationId, membership.organizationId)))
      .limit(1),
    adminDb
      .select({ resourceKey: rolePermissions.resourceKey, actionsJson: rolePermissions.actionsJson })
      .from(rolePermissions)
      .where(and(eq(rolePermissions.organizationId, membership.organizationId), eq(rolePermissions.roleId, membership.roleId))),
  ]);

  const permissions: Record<string, string[]> = {};

  if (permRows.length > 0) {
    for (const pr of permRows) {
      permissions[pr.resourceKey] = pr.actionsJson;
    }
  } else if (roleRow?.isSystemTemplate) {
    for (const pr of getDefaultRolePermissions(roleRow.name)) {
      permissions[pr.resourceKey] = pr.actions;
    }
  }

  const caps = membership.isOrgAdmin
    ? { actorRole: 'owner' as const, canOverrideWarranty: true }
    : mapRoleCapabilities(roleRow?.name, permissions, roleRow?.isSystemTemplate === true);
  const canViewCost =
    !membership.hideCostAndMargin &&
    (membership.isOrgAdmin ||
      caps.actorRole === 'owner' ||
      Boolean(permissions.cost_visibility?.includes('view')) ||
      membership.showLastPurchasePrice);
  const canOverridePrice =
    (membership.isOrgAdmin || caps.actorRole === 'owner' || Boolean(permissions.price_override?.includes('approve'))) &&
    (!membership.fixedSaleRate || membership.isOrgAdmin);

  return {
    membership,
    organization,
    roleName: roleRow?.name ?? caps.actorRole,
    actorRole: caps.actorRole,
    canOverrideWarranty: caps.canOverrideWarranty,
    canOverridePrice,
    canViewCost,
    permissions,
  };
}
