import { OpenAPIHono, z } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import {
  createApprovalRequestSchema, createRoleSchema, createTaskSchema, decideApprovalSchema,
  setMemberLocksSchema, setRolePermissionsSchema, updateMemberPolicySchema, updateTaskStatusSchema,
} from '@tezaccount/shared';
import { assertPermissionOrRole, requireAnyPermission, requireOrgAdmin, requireRoles, type ApiEnv } from '../../infra/tenant-context.js';
import { createApprovalRequest, createTask, decideApprovalRequest } from './governance-ops.service.js';
import { createRole, setRolePermissions, updateMemberPolicy } from './governance-rbac.service.js';
import { updateTask } from './governance-tasks.service.js';
import { getGovernanceOverview } from './governance.query.js';
import { memberLockHistory } from './member-locks.query.js';
import { setMemberLocks } from './member-locks.service.js';
import { actorOf, apiRoute, idParamSchema } from '../../infra/route-helpers.js';

const userIdParam = z.object({ userId: z.string().uuid() });
const lockPath = '/api/governance/members/lock-dates';
const lockQuery = z.object({
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
  policyId: z.string().uuid().optional(),
});

export function createGovernanceRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.get(lockPath, requireOrgAdmin());
  router.patch(lockPath, requireOrgAdmin());
  router.openapi(apiRoute({ method: 'get', path: lockPath, tag: 'Users & Roles', summary: 'Member date lock history', query: lockQuery }), async c => c.json(await memberLockHistory(db, c.var, c.req.valid('query'))));
  router.openapi(apiRoute({ method: 'patch', path: lockPath, tag: 'Users & Roles', summary: 'Apply one lock rule to the selected active members', body: setMemberLocksSchema, bodyRequired: true }), async c => c.json(await setMemberLocks(db, c.var, c.req.valid('json'))));
  router.get('/api/governance/overview', requireAnyPermission(['roles_rbac', 'user_policies'], 'view', ['owner', 'manager']));
  router.post('/api/governance/roles', requireOrgAdmin());
  router.put('/api/governance/roles/*', requireOrgAdmin());
  router.patch('/api/governance/members/*', requireOrgAdmin());
  router.post('/api/governance/approvals', requireRoles('owner', 'manager', 'clerk'));
  router.post('/api/governance/approvals/:id/decide', requireRoles('owner', 'manager'));
  router.post('/api/governance/tasks', requireRoles('owner', 'manager', 'clerk'));
  router.patch('/api/governance/tasks/*', requireRoles('owner', 'manager', 'clerk'));

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/governance/overview', tag: 'Governance & RBAC',
      summary: '124-scope RBAC matrix, member policies, approvals, tasks, and audit log',
    }),
    async (c) =>
      c.json(
        await getGovernanceOverview(db, c.get('organizationId'), actorOf(c))
      )
  );

  router.openapi(
    apiRoute({ method: 'post', path: '/api/governance/roles', tag: 'Governance & RBAC', summary: 'Created custom role', status: 201, body: createRoleSchema }),
    async (c) => {
      const res = await createRole(db, {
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
      method: 'put', path: '/api/governance/roles/{id}/permissions', tag: 'Governance & RBAC', summary: 'Updated granular role permissions',
      params: idParamSchema, body: setRolePermissionsSchema,
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const res = await setRolePermissions(db, {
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
    apiRoute({
      method: 'patch', path: '/api/governance/members/{userId}/policy', tag: 'Governance & RBAC',
      summary: 'Updated per-user lock date and commercial guardrails', params: userIdParam, body: updateMemberPolicySchema,
    }),
    async (c) => {
      const { userId } = c.req.valid('param');
      const res = await updateMemberPolicy(db, {
        ...c.req.valid('json'),
        targetUserId: userId,
        organizationId: c.get('organizationId'),
        actorId: c.get('actorId'),
        actorIsOrgAdmin: c.get('isOrgAdmin'),
      });

      return c.json({ ok: true, ...res });
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/governance/approvals', tag: 'Governance & RBAC', summary: 'Created approval request', status: 201,
      body: createApprovalRequestSchema,
    }),
    async (c) => {
      const res = await createApprovalRequest(db, {
        ...c.req.valid('json'),
        organizationId: c.get('organizationId'),
        actorId: c.get('actorId'),
      });

      return c.json({ ok: true, ...res }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/governance/approvals/{id}/decide', tag: 'Governance & RBAC', summary: 'Approved or rejected pending request',
      params: idParamSchema, body: decideApprovalSchema,
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const res = await decideApprovalRequest(db, {
        ...c.req.valid('json'),
        approvalId: id,
        organizationId: c.get('organizationId'),
        actorId: c.get('actorId'),
      });

      return c.json({ ok: true, ...res });
    }
  );

  router.openapi(
    apiRoute({ method: 'post', path: '/api/governance/tasks', tag: 'Governance & RBAC', summary: 'Created Task Center item', status: 201, body: createTaskSchema }),
    async (c) => {
      const body = c.req.valid('json');

      if (body.assigneeId !== undefined && body.assigneeId !== c.get('actorId')) {
        assertPermissionOrRole(c.get('permissions'), c.get('isOrgAdmin'), c.get('actorRole'), 'task_assign', 'modify', 'owner', 'manager');
      }

      const res = await createTask(db, {
        ...body,
        organizationId: c.get('organizationId'),
        actorId: c.get('actorId'),
      });

      return c.json({ ok: true, ...res }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'patch', path: '/api/governance/tasks/{id}', tag: 'Governance & RBAC', summary: 'Updated task status', params: idParamSchema,
      body: updateTaskStatusSchema,
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const body = c.req.valid('json');

      if (body.assigneeId !== undefined && body.assigneeId !== c.get('actorId')) {
        assertPermissionOrRole(c.get('permissions'), c.get('isOrgAdmin'), c.get('actorRole'), 'task_assign', 'modify', 'owner', 'manager');
      }

      const res = await updateTask(db, {
        ...body,
        taskId: id,
        organizationId: c.get('organizationId'),
        actorId: c.get('actorId'),
      });

      return c.json({ ok: true, ...res });
    }
  );

  return router;
}
