import { OpenAPIHono, z } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import { auditUserIdSchema, createMemberSchema, isoDateSchema, updateRoleSchema } from '@tezaccount/shared';
import { requireAnyPermission, requireOrgAdmin, requireRoles, type ApiEnv } from '../../infra/tenant-context.js';
import { addOrgMember, deleteCustomRole, updateRoleDetails } from './governance-members.service.js';
import { deleteTask, getTasksWorkspace, queryAuditLogs, queryAuditOptions } from './governance-tasks.service.js';
import { apiRoute, idParamSchema } from '../../infra/route-helpers.js';

const auditQuery = z.object({
  entityType: z.string().max(64).optional(),
  eventType: z.string().max(64).optional(),
  auditUserId: auditUserIdSchema.optional(),
  fromDate: isoDateSchema.optional(),
  toDate: isoDateSchema.optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
  offset: z.coerce.number().int().min(0).max(1_000_000).optional(),
}).refine(q => !q.fromDate || !q.toDate || q.fromDate <= q.toDate);

export function createGovernanceExtRoutes(db: TezAccountDb, adminDb: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.post('/api/governance/members', requireOrgAdmin());
  router.patch('/api/governance/roles/*', requireOrgAdmin());
  router.delete('/api/governance/roles/*', requireOrgAdmin());
  router.get('/api/governance/tasks', requireAnyPermission(['task_center'], 'view', ['owner', 'manager', 'clerk']));
  router.delete('/api/governance/tasks/*', requireRoles('owner', 'manager'));

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/governance/members', tag: 'Users & Roles', summary: 'Added team member to organization', status: 201,
      body: createMemberSchema,
    }),
    async (c) => {
      const res = await addOrgMember(db, adminDb, {
        ...c.req.valid('json'),
        organizationId: c.get('organizationId'),
        actorId: c.get('actorId'),
        actorIsOrgAdmin: c.get('isOrgAdmin'),
      });

      return c.json({ ok: true, ...res }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'patch', path: '/api/governance/roles/{id}', tag: 'Users & Roles', summary: 'Updated custom role details', params: idParamSchema,
      body: updateRoleSchema,
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const res = await updateRoleDetails(db, {
        ...c.req.valid('json'),
        roleId: id,
        organizationId: c.get('organizationId'),
        actorId: c.get('actorId'),
        actorIsOrgAdmin: c.get('isOrgAdmin'),
      });

      return c.json({ ok: true, ...res });
    }
  );

  router.openapi(
    apiRoute({ method: 'delete', path: '/api/governance/roles/{id}', tag: 'Users & Roles', summary: 'Deleted unused custom role', params: idParamSchema }),
    async (c) => {
      const { id } = c.req.valid('param');
      const res = await deleteCustomRole(db, {
        roleId: id,
        organizationId: c.get('organizationId'),
        actorId: c.get('actorId'),
        actorIsOrgAdmin: c.get('isOrgAdmin'),
      });

      return c.json({ ok: true, ...res });
    }
  );

  router.openapi(
    apiRoute({ method: 'get', path: '/api/governance/tasks', tag: 'Task Center', summary: 'Tasks and pending approvals for Task Center' }),
    async (c) =>
      c.json(
        await getTasksWorkspace(db, c.get('organizationId'), {
          actorRole: c.get('actorRole'),
          isOrgAdmin: c.get('isOrgAdmin'),
          permissions: c.get('permissions'),
        })
      )
  );

  router.openapi(
    apiRoute({ method: 'delete', path: '/api/governance/tasks/{id}', tag: 'Task Center', summary: 'Deleted task', params: idParamSchema }),
    async (c) => {
      const { id } = c.req.valid('param');
      const res = await deleteTask(db, {
        taskId: id,
        organizationId: c.get('organizationId'),
        actorId: c.get('actorId'),
      });

      return c.json({ ok: true, ...res });
    }
  );

  router.openapi(
    apiRoute({ method: 'get', path: '/api/governance/audit-options', tag: 'Activity History', summary: 'Recorded activity types and actors' }),
    async c => c.json(await queryAuditOptions(db, c.get('organizationId'), {
      actorId: c.get('actorId'), actorRole: c.get('actorRole'),
      hideCostAndMargin: c.get('hideCostAndMargin'), permissions: c.get('permissions'),
    }))
  );

  router.openapi(
    apiRoute({ method: 'get', path: '/api/governance/audit-logs', tag: 'Activity History', summary: 'Filtered activity history log', query: auditQuery }),
    async (c) => {
      const q = c.req.valid('query');

      return c.json(
        await queryAuditLogs(db, {
          organizationId: c.get('organizationId'),
          ...q,
          auditType: q.eventType, auditEntityType: q.entityType,
          actor: {
            actorId: c.get('actorId'),
            actorRole: c.get('actorRole'),
            hideCostAndMargin: c.get('hideCostAndMargin'),
            permissions: c.get('permissions'),
          },
        })
      );
    }
  );

  return router;
}
