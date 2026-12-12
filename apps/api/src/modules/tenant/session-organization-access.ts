import { and, eq, gt, isNotNull, isNull, or } from 'drizzle-orm';
import {
  auditLogs, authSessions, organizations, orgMemberPolicies, withTenantTx, type TezAccountDb,
} from '@tezaccount/db';
import { ForbiddenError, UnauthorizedError } from '../../infra/errors.js';
import { MigrationHoldError } from '../../infra/migration-hold.js';

export const outsideReview = and(isNull(organizations.reviewAsOf), isNull(organizations.reviewOwnerId));

export function sessionMembership(userId: string) {
  return and(
    eq(orgMemberPolicies.userId, userId),
    eq(orgMemberPolicies.status, 'active'),
    or(outsideReview, and(
      eq(organizations.migrationHold, true),
      eq(organizations.status, 'active'),
      isNotNull(organizations.reviewAsOf),
      eq(organizations.reviewOwnerId, userId),
      eq(orgMemberPolicies.isOrgAdmin, true),
    )),
  );
}

export const selectableOrganization = or(eq(organizations.migrationHold, false), isNotNull(organizations.reviewAsOf));

export async function switchSessionOrganization(
  adminDb: TezAccountDb, userId: string, sessionId: string, organizationId: string
) {
  await withTenantTx(adminDb, organizationId, async tx => {
    const [target] = await tx
      .select({ held: organizations.migrationHold, reviewAsOf: organizations.reviewAsOf })
      .from(orgMemberPolicies)
      .innerJoin(organizations, eq(organizations.id, orgMemberPolicies.organizationId))
      .where(and(eq(organizations.id, organizationId), sessionMembership(userId)))
      .for('share');

    if (!target) {
      throw new ForbiddenError('You do not have an active membership in this organization');
    }

    if (target.held && !target.reviewAsOf) {
      throw new MigrationHoldError();
    }

    const [updated] = await tx.update(authSessions)
      .set({ activeOrganizationId: organizationId, updatedAt: new Date() })
      .where(and(eq(authSessions.id, sessionId), eq(authSessions.userId, userId), gt(authSessions.expiresAt, new Date())))
      .returning({ id: authSessions.id });

    if (!updated) {
      throw new UnauthorizedError('Authenticated session is required to switch organization');
    }

    await tx.insert(auditLogs).values({
      organizationId, actorId: userId, eventType: 'switch_organization', entityType: 'organization',
      entityId: organizationId, diffJson: { sessionId },
    });
  });
}
