import { OpenAPIHono, z } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import type { ApiEnv } from '../../infra/tenant-context.js';
import { getChequePreview, printRequestSchema, requestChequePrint } from './cheque-print.service.js';
import { apiRoute, idParamSchema } from '../../infra/route-helpers.js';

const path = '/api/banking/pdcs/{id}/print';

export function createChequePrintRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.openapi(
    apiRoute({
      method: 'get', path, tag: 'Banking & PDC', summary: 'Current payable cheque fields and optional print request history', params: idParamSchema,
      query: z.object({ history: z.literal('1').optional() }),
    }),
    async c => {
      const preview = await getChequePreview(db, c.var, c.req.valid('param').id, c.req.valid('query').history === '1');

      c.header('Cache-Control', 'private, no-store');

      return c.json(preview);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path, tag: 'Banking & PDC', summary: 'Recorded cheque print request', params: idParamSchema, body: printRequestSchema,
      bodyRequired: true,
    }),
    async c => {
      const result = await requestChequePrint(db, c.var, c.req.valid('param').id, c.req.valid('json'));

      c.header('Cache-Control', 'private, no-store');

      return c.json(result);
    }
  );

  return router;
}
