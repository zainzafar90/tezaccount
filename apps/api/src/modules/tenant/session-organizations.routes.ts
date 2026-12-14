import { OpenAPIHono } from '@hono/zod-openapi';
import { and, asc, eq } from 'drizzle-orm';
import {
  orgMemberPolicies,
  organizations,
  roles,
  type TezAccountDb,
} from '@tezaccount/db';
import { switchActiveOrganizationSchema } from '@tezaccount/shared';
import type { TezAccountAuth } from '../../infra/auth.js';
import { UnauthorizedError } from '../../infra/errors.js';
import type { ApiEnv, AuthenticatedContext } from '../../infra/tenant-context.js';
import { outsideReview, selectableOrganization, sessionMembership, switchSessionOrganization } from './session-organization-access.js';
import { resolveActiveMembershipTx } from './session-membership.helper.js';
import { apiRoute } from '../../infra/route-helpers.js';

export interface SessionOrgRoutesOptions {
  auth: TezAccountAuth | null;
  adminDb: TezAccountDb;
  db: TezAccountDb;
  devFallbackSession?: AuthenticatedContext;
}

export function createSessionOrganizationRoutes(options: SessionOrgRoutesOptions) {
  const router = new OpenAPIHono<ApiEnv>();

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/session/organizations', tag: 'Session', summary: 'Organizations accessible to the current user',
      responses: {
        200: { description: 'Organizations accessible to the current user' },
        401: { description: 'Unauthenticated' },
      },
    }),
    async (c) => {
      const authSession = options.auth ? await options.auth.getSession(c.req.raw.headers) : null;
      const userId = authSession?.user?.id;

      if (userId) {
        const activeResolved = await resolveActiveMembershipTx(
          options.adminDb,
          userId,
          authSession?.session?.activeOrganizationId,
          authSession?.session?.id
        );
        const activeOrgId = activeResolved?.membership.organizationId ?? null;
        const rows = await options.adminDb
          .select({
            id: organizations.id,
            name: organizations.name,
            slug: organizations.slug,
            baseCurrency: organizations.baseCurrency,
            isOrgAdmin: orgMemberPolicies.isOrgAdmin,
            roleName: roles.name,
          })
          .from(orgMemberPolicies)
          .innerJoin(organizations, eq(organizations.id, orgMemberPolicies.organizationId))
          .leftJoin(roles, eq(roles.id, orgMemberPolicies.roleId))
          .where(and(sessionMembership(userId), selectableOrganization))
          .orderBy(asc(orgMemberPolicies.createdAt), asc(organizations.name));

        return c.json({
          organizations: rows.map((row) => ({
            id: row.id,
            name: row.name,
            slug: row.slug,
            baseCurrency: row.baseCurrency,
            roleName: row.roleName ?? 'Member',
            isOrgAdmin: row.isOrgAdmin,
            isActive: row.id === activeOrgId,
          })),
        });
      }

      if (options.devFallbackSession) {
        const [orgRow] = await options.adminDb
          .select()
          .from(organizations)
          .where(and(eq(organizations.id, options.devFallbackSession.organizationId), outsideReview))
          .limit(1);

        return c.json({
          organizations: orgRow
            ? [
                {
                  id: orgRow.id,
                  name: orgRow.name,
                  slug: orgRow.slug,
                  baseCurrency: orgRow.baseCurrency,
                  roleName: 'Organization Owner',
                  isOrgAdmin: true,
                  isActive: true,
                },
              ]
            : [],
        });
      }

      throw new UnauthorizedError('Sign in to list accessible organizations');
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/session/active-organization', tag: 'Session', summary: 'Updated active organization on current session',
      body: switchActiveOrganizationSchema,
      responses: {
        200: { description: 'Updated active organization on current session' },
        401: { description: 'Unauthenticated' },
        403: { description: 'User does not hold an active membership in target organization' },
      },
    }),
    async (c) => {
      const authSession = options.auth ? await options.auth.getSession(c.req.raw.headers) : null;
      const userId = authSession?.user?.id;
      const sessionId = authSession?.session?.id;

      if (!userId || !sessionId) {
        throw new UnauthorizedError('Authenticated session is required to switch organization');
      }

      const body = c.req.valid('json');

      await switchSessionOrganization(options.adminDb, userId, sessionId, body.organizationId);

      return c.json({ ok: true, organizationId: body.organizationId });
    }
  );

  return router;
}
