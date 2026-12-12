import type { Context } from 'hono';
import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi';
import { withTenantTx, type TezAccountDb } from '@tezaccount/db';
import {
  fxPartyDecisionSchema, fxPartyPolicySchema, fxPartySelectionSchema, fxPartySubmissionSchema, fxPartyTypeSchema,
  isoDateSchema, runMonthEndRevaluationSchema,
} from '@tezaccount/shared';
import { DomainError, ForbiddenError } from '../../infra/errors.js';
import { assertPermissionOrRole, hasActorPermission, type ApiEnv } from '../../infra/tenant-context.js';
import { canActorViewBankDetails, isCostHiddenForActorTx } from '../pdf/pdf-access.helper.js';
import { saveFxPartyPolicy } from './fx-party-policy.js';
import { getFxPartyDesk } from './fx-party.query.js';
import { decidePartyFx, previewFx, submitPartyFx } from './fx-party.service.js';

async function checkFxAccess(db: TezAccountDb, c: Context<ApiEnv>, action: 'view' | 'add' | 'approve') {
  const { actorRole, actorId, isOrgAdmin, organizationId, permissions, hideCostAndMargin } = c.var;

  assertPermissionOrRole(permissions, isOrgAdmin, actorRole, 'fx_revaluation', action, 'owner', 'manager');

  const hidden = await withTenantTx(
    db, organizationId,
    tx => isCostHiddenForActorTx(tx, organizationId, actorId, actorRole, permissions, hideCostAndMargin),
    { accessMode: 'read only' }
  );

  if (hidden) {
    throw new ForbiddenError('FX revaluation is restricted by role or member cost policy');
  }
}

function writer(c: Context<ApiEnv>) {
  const idempotencyKey = c.req.header('Idempotency-Key')?.trim();

  if (!idempotencyKey || idempotencyKey.length > 120) {
    throw new DomainError('A valid Idempotency-Key is required');
  }

  return { organizationId: c.get('organizationId'), actorId: c.get('actorId'), idempotencyKey };
}

export function createFxPartyRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();
  const tags = ['Multi-Currency & FX'];
  const query = z.object({ partyType: fxPartyTypeSchema, asOfDate: isoDateSchema });

  router.openapi(createRoute({
    method: 'get', path: '/api/fx/party', tags,
    request: { query },
    responses: { 200: { description: 'Party balances and approvals in this Branch' } },
  }), async c => {
    await checkFxAccess(db, c, 'view');

    const { actorId, organizationId, isOrgAdmin, actorRole, permissions } = c.var;
    const can = (action: string) => {
      if (isOrgAdmin || permissions !== undefined) {
        return hasActorPermission({ isOrgAdmin, permissions }, 'fx_revaluation', action);
      }

      return actorRole === 'owner' || actorRole === 'manager';
    };

    return c.json(await getFxPartyDesk(db, {
      ...c.req.valid('query'), organizationId, actorId,
      canConfigure: Boolean(isOrgAdmin), canSubmit: can('add'), canApprove: can('approve'),
    }));
  });

  router.openapi(createRoute({
    method: 'patch', path: '/api/fx/party/policy', tags,
    request: { body: { content: { 'application/json': { schema: fxPartyPolicySchema } } } },
    responses: { 200: { description: 'Update one party revaluation policy' } },
  }), async c => {
    if (!c.get('isOrgAdmin')) {
      throw new ForbiddenError('Only an Organization administrator can change this policy');
    }

    return c.json(await saveFxPartyPolicy(db, c.get('organizationId'), c.get('actorId'), c.req.valid('json')));
  });

  router.openapi(createRoute({
    method: 'post', path: '/api/fx/party/preview', tags,
    request: { body: { content: { 'application/json': { schema: fxPartySelectionSchema } } } },
    responses: { 200: { description: 'Exact preview of selected balances' } },
  }), async c => {
    await checkFxAccess(db, c, 'view');

    return c.json(await previewFx(db, c.get('organizationId'), c.req.valid('json')));
  });

  router.openapi(createRoute({
    method: 'post', path: '/api/fx/month-end-preview', tags,
    request: { body: { content: { 'application/json': { schema: runMonthEndRevaluationSchema } } } },
    responses: { 200: { description: 'Exact preview of month-end entries' } },
  }), async c => {
    await checkFxAccess(db, c, 'add');

    return c.json(await previewFx(db, c.get('organizationId'), c.req.valid('json'), canActorViewBankDetails(c.var)));
  });

  router.openapi(createRoute({
    method: 'post', path: '/api/fx/party/submit', tags,
    request: { body: { content: { 'application/json': { schema: fxPartySubmissionSchema } } } },
    responses: { 201: { description: 'Post or request an independent decision' } },
  }), async c => {
    await checkFxAccess(db, c, 'add');

    return c.json(await submitPartyFx(db, writer(c), c.req.valid('json')), 201);
  });

  router.openapi(createRoute({
    method: 'post', path: '/api/fx/party/decide', tags,
    request: { body: { content: { 'application/json': { schema: fxPartyDecisionSchema } } } },
    responses: { 201: { description: 'Approve and post or reject with a reason' } },
  }), async c => {
    await checkFxAccess(db, c, 'approve');

    return c.json(await decidePartyFx(db, writer(c), c.req.valid('json')), 201);
  });

  return router;
}
