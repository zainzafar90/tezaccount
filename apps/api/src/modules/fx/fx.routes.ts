import { OpenAPIHono } from '@hono/zod-openapi';
import { withTenantTx, type TezAccountDb } from '@tezaccount/db';
import { postFxRevaluationSchema, runMonthEndRevaluationSchema, upsertExchangeRateSchema } from '@tezaccount/shared';
import { ForbiddenError } from '../../infra/errors.js';
import { assertPermissionOrRole, requireRoles, type ApiEnv } from '../../infra/tenant-context.js';
import { canActorViewBankDetails, isCostHiddenForActorTx } from '../pdf/pdf-access.helper.js';
import { listFxExposures, runMonthEndFxRevaluation } from './fx-month-end.service.js';
import { getFxOverview } from './fx.query.js';
import { createFxPartyRoutes } from './fx-party.routes.js';
import { postFxRevaluation, upsertExchangeRate } from './fx.service.js';
import { actorOf, apiRoute } from '../../infra/route-helpers.js';

export function createFxRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.post('/api/fx/*', requireRoles('owner', 'manager'));

  router.openapi(
    apiRoute({ method: 'get', path: '/api/fx/overview', tag: 'Multi-Currency & FX', summary: '148 currencies, spot exchange rates, and FX revaluations' }),
    async (c) => {
      assertPermissionOrRole(c.get('permissions'), c.get('isOrgAdmin'), c.get('actorRole'), 'currencies_fx', 'view', 'owner', 'manager');

      return c.json(
        await getFxOverview(db, c.get('organizationId'), actorOf(c))
      );
    }
  );

  router.openapi(
    apiRoute({ method: 'post', path: '/api/fx/rates', tag: 'Multi-Currency & FX', summary: 'Upserted spot exchange rate', status: 201, body: upsertExchangeRateSchema }),
    async (c) => {
      const body = c.req.valid('json');
      const res = await upsertExchangeRate(db, {
        ...body,
        organizationId: c.get('organizationId'),
        actorId: c.get('actorId'),
      });

      return c.json({ ok: true, ...res }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/fx/revalue', tag: 'Multi-Currency & FX', summary: 'Posted period-end FX revaluation journal (FXR)', status: 201,
      body: postFxRevaluationSchema,
    }),
    async (c) => {
      const orgId = c.get('organizationId');
      const hideCost = await withTenantTx(
        db, orgId,
        (tx) => isCostHiddenForActorTx(tx, orgId, c.get('actorId'), c.get('actorRole'), c.get('permissions'), c.get('hideCostAndMargin')),
        { accessMode: 'read only' }
      );

      if (hideCost) {
        throw new ForbiddenError('FX revaluation is restricted by role or member cost policy');
      }

      const canViewBanks = canActorViewBankDetails({
        actorId: c.get('actorId'),
        actorRole: c.get('actorRole'),
        isOrgAdmin: c.get('isOrgAdmin'),
        permissions: c.get('permissions'),
      });
      const body = c.req.valid('json');
      const { revaluation, replayed } = await postFxRevaluation(db, {
        ...body,
        organizationId: orgId,
        actorId: c.get('actorId'),
        canViewBanks,
        idempotencyKey: c.req.header('Idempotency-Key'),
      });

      return c.json({ ok: true, revaluation, replayed }, 201);
    }
  );

  router.openapi(
    apiRoute({ method: 'get', path: '/api/fx/exposures', tag: 'Multi-Currency & FX', summary: 'Open foreign-currency bank and AP exposures' }),
    async (c) => {
      assertPermissionOrRole(c.get('permissions'), c.get('isOrgAdmin'), c.get('actorRole'), 'currencies_fx', 'view', 'owner', 'manager');
      const orgId = c.get('organizationId');
      const hideCost = await withTenantTx(
        db,
        orgId,
        (tx) => isCostHiddenForActorTx(tx, orgId, c.get('actorId'), c.get('actorRole'), c.get('permissions'), c.get('hideCostAndMargin')),
        { accessMode: 'read only' }
      );

      if (hideCost) {
        throw new ForbiddenError('FX exposures are restricted by role or member cost policy');
      }

      const canViewBanks = canActorViewBankDetails({
        actorId: c.get('actorId'),
        actorRole: c.get('actorRole'),
        isOrgAdmin: c.get('isOrgAdmin'),
        permissions: c.get('permissions'),
      });

      return c.json(
        await listFxExposures(db, {
          organizationId: orgId,
          asOfDate: c.req.query('asOfDate'),
          canViewBanks,
        })
      );
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/fx/revalue-month-end', tag: 'Multi-Currency & FX',
      summary: 'Posted auto-reversing month-end FX revaluations across foreign banks and AP', status: 201, body: runMonthEndRevaluationSchema,
    }),
    async (c) => {
      const orgId = c.get('organizationId');
      const hideCost = await withTenantTx(
        db, orgId,
        (tx) => isCostHiddenForActorTx(tx, orgId, c.get('actorId'), c.get('actorRole'), c.get('permissions'), c.get('hideCostAndMargin')),
        { accessMode: 'read only' }
      );

      if (hideCost) {
        throw new ForbiddenError('FX revaluation is restricted by role or member cost policy');
      }

      const canViewBanks = canActorViewBankDetails({
        actorId: c.get('actorId'),
        actorRole: c.get('actorRole'),
        isOrgAdmin: c.get('isOrgAdmin'),
        permissions: c.get('permissions'),
      });
      const body = c.req.valid('json');
      const { batch, replayed } = await runMonthEndFxRevaluation(db, {
        requirePreview: true,
        ...body,
        organizationId: orgId,
        actorId: c.get('actorId'),
        canViewBanks,
        idempotencyKey: c.req.header('Idempotency-Key'),
      });

      return c.json({ ok: true, batch, replayed }, 201);
    }
  );

  router.route('/', createFxPartyRoutes(db));

  return router;
}
