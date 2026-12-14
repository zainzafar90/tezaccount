import { OpenAPIHono } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import { TRADE_KINDS } from '@tezaccount/shared';
import { requireAnyPermission, requirePermission, type ApiEnv } from '../../infra/tenant-context.js';
import { tradeRegisterQuery } from './trade-register-input.js';
import { readTradeRegister, tradeFieldOptions, TRADE_RESOURCES } from './trade-register.query.js';
import { apiRoute } from '../../infra/route-helpers.js';

export function createTradeRegisterRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  for (const area of ['sales', 'purchases'] as const) {
    const path = `/api/${area}/all` as const;
    const fieldsPath = `${path}/fields` as const;
    const resources = TRADE_KINDS[area].map(kind => TRADE_RESOURCES[kind]);

    router.get(path, requireAnyPermission(resources, 'view'));
    router.openapi(apiRoute({ method: 'get', path, tag: 'Registers', summary: 'Permitted documents in one ordered page', query: tradeRegisterQuery }), async c => c.json(await readTradeRegister(db, c.var, area, c.req.valid('query'))));

    router.get(fieldsPath, requireAnyPermission(resources, 'view'), requirePermission(area === 'sales' ? 'customers' : 'suppliers', 'view'));
    router.openapi(apiRoute({ method: 'get', path: fieldsPath, tag: 'Registers', summary: 'Distinct directory choices by Custom Field' }), async c => c.json(await tradeFieldOptions(db, c.get('organizationId'), area)));
  }

  return router;
}
