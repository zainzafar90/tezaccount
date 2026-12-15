import { OpenAPIHono } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import {
  createPdcSchema,
  documentDraftPostingSchema,
  postBankTransferSchema,
  postCashVoucherSchema,
  postContraPaymentSchema,
  transitionPdcSchema,
} from '@tezaccount/shared';
import { assertActorPermission, assertPermissionOrRole, requireRoles, type ApiEnv } from '../../infra/tenant-context.js';
import { listActiveBankAccounts } from '../ledger/accounts.query.js';
import { getExpenseFormLookup } from './banking-expense-form.query.js';
import { getBankingOverview } from './banking.query.js';
import { postBankTransfer, postCashVoucher } from './cash-transfer.service.js';
import { postContraPayment } from './contra-payment.service.js';
import { createPdc, transitionPdc } from './pdc.service.js';
import { apiRoute, idParamSchema, writeActorOf } from '../../infra/route-helpers.js';

export function createBankingRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.post('/api/banking/pdcs', requireRoles('owner', 'manager', 'clerk'));
  router.post('/api/banking/vouchers', requireRoles('owner', 'manager', 'clerk'));
  router.post('/api/banking/transfers', requireRoles('owner', 'manager'));
  router.post('/api/banking/contra', requireRoles('owner', 'manager'));

  router.openapi(
    apiRoute({ method: 'get', path: '/api/banking/accounts', tag: 'Banking & PDC', summary: 'Active bank & cash accounts with live balances' }),
    async (c) => {
      const perms = c.get('permissions');
      const role = c.get('actorRole');
      const canViewDetails =
        c.get('isOrgAdmin') === true ||
        (perms !== undefined ? Boolean(perms.bank_accounts?.includes('view')) : role === 'owner' || role === 'manager');

      return c.json(
        await listActiveBankAccounts(
          db,
          c.get('organizationId'),
          {
            actorId: c.get('actorId'),
            actorRole: role,
            hideCostAndMargin: c.get('hideCostAndMargin'),
            permissions: perms,
          },
          canViewDetails
        )
      );
    }
  );

  router.openapi(
    apiRoute({ method: 'get', path: '/api/banking/overview', tag: 'Banking & PDC', summary: 'Live cash/bank balances and post-dated cheques' }),
    async (c) => {
      assertPermissionOrRole(c.get('permissions'), c.get('isOrgAdmin'), c.get('actorRole'), 'bank_accounts', 'view', 'owner', 'manager', 'clerk');
      const data = await getBankingOverview(db, c.get('organizationId'), {
        actorId: c.get('actorId'),
        actorRole: c.get('actorRole'),
        hideCostAndMargin: c.get('hideCostAndMargin'),
        permissions: c.get('permissions'),
      });

      return c.json(data);
    }
  );

  router.openapi(
    apiRoute({ method: 'get', path: '/api/banking/expense-form', tag: 'Banking & PDC', summary: 'Payment and expense nominals for the quick expense form' }),
    async (c) => {
      assertActorPermission(c.get('permissions'), c.get('isOrgAdmin'), 'expense_vouchers', 'add');

      return c.json(await getExpenseFormLookup(db, c.get('organizationId')));
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/banking/pdcs', tag: 'Banking & PDC', summary: 'Recorded off-ledger post-dated cheque', status: 201,
      body: createPdcSchema.and(documentDraftPostingSchema),
    }),
    async (c) => {
      const body = c.req.valid('json');

      const resource = body.direction === 'PDCR' ? 'pdc_receivable' : 'pdc_payable';

      assertActorPermission(c.get('permissions'), c.get('isOrgAdmin'), resource, 'add');

      if (body.draft) {
        assertActorPermission(c.get('permissions'), c.get('isOrgAdmin'), 'tranche_receipts', 'add');
      }

      const { pdc, replayed } = await createPdc(db, { ...body, ...writeActorOf(c) });

      return c.json({ ok: true, pdc, replayed }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/banking/pdcs/{id}/transition', tag: 'Banking & PDC', summary: 'Transitioned PDC state (posts SR/VP only on CLEAR)',
      params: idParamSchema, body: transitionPdcSchema,
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const body = c.req.valid('json');
      const { pdc, replayed } = await transitionPdc(db, { ...body, pdcId: id, ...writeActorOf(c), actorRole: c.get('actorRole'), actorIsOrgAdmin: c.get('isOrgAdmin'), actorPermissions: c.get('permissions') });

      return c.json({ ok: true, pdc, replayed });
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/banking/transfers', tag: 'Banking & PDC', summary: 'Posted inter-bank / cashbox transfer (TRI)', status: 201,
      body: postBankTransferSchema.and(documentDraftPostingSchema),
    }),
    async (c) => {
      const body = c.req.valid('json');
      const { transfer, replayed } = await postBankTransfer(db, { ...body, ...writeActorOf(c) });

      return c.json({ ok: true, transfer, replayed }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/banking/vouchers', tag: 'Banking & PDC', summary: 'Posted expense (EP) or other receipt (ER)', status: 201,
      body: postCashVoucherSchema.and(documentDraftPostingSchema),
    }),
    async (c) => {
      const body = c.req.valid('json');

      assertActorPermission(
        c.get('permissions'),
        c.get('isOrgAdmin'),
        body.docType === 'ER' ? 'other_receipts' : 'expense_vouchers',
        'add'
      );
      const { voucher, replayed } = await postCashVoucher(db, { ...body, ...writeActorOf(c) });

      return c.json({ ok: true, voucher, replayed }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/banking/contra', tag: 'Banking & PDC', summary: 'Posted AR <-> AP Contra Payment (CN)', status: 201,
      body: postContraPaymentSchema,
    }),
    async (c) => {
      const body = c.req.valid('json');
      const { contra, replayed } = await postContraPayment(db, { ...body, ...writeActorOf(c) });

      return c.json({ ok: true, contra, replayed }, 201);
    }
  );

  return router;
}
