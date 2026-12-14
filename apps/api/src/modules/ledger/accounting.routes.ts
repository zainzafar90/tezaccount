import { OpenAPIHono } from '@hono/zod-openapi';
import type { TezAccountDb } from '@tezaccount/db';
import {
  createAccountSchema,
  createManualJournalSchema, documentDraftPostingSchema,
  reportQuerySchema,
  reverseJournalSchema,
  updateAccountSchema,
} from '@tezaccount/shared';
import { requirePermission, requireRoles, type ApiEnv } from '../../infra/tenant-context.js';
import { parseListPageQuery, resolvePage } from '../../infra/pagination.helper.js';
import { getJournalEntryDetail } from './journal-detail.query.js';
import { listJournalEntriesAndAccounts } from './accounting-journals.query.js';
import { getAccountingStatements } from './accounting.query.js';
import { listChartOfAccounts } from './accounts.query.js';
import { createAccount, updateAccount } from './accounts.service.js';
import { postManualJournal, reverseJournalEntry } from './manual-journal.service.js';
import { actorOf, apiRoute, idParamSchema, writeActorOf } from '../../infra/route-helpers.js';

export function createAccountingRoutes(db: TezAccountDb) {
  const router = new OpenAPIHono<ApiEnv>();

  router.post('/api/accounting/*', requireRoles('owner', 'manager'));
  router.post('/api/accounting/journals', requirePermission('manual_journals', 'add'));
  router.post('/api/accounting/journals/:id/reverse', requirePermission('journal_reversals', 'add'));
  router.patch('/api/accounting/*', requireRoles('owner', 'manager'));

  router.openapi(
    apiRoute({ method: 'get', path: '/api/accounting/accounts', tag: 'Accounting & Ledger', summary: 'Chart of Accounts with sections and live balances' }),
    async (c) =>
      c.json(
        await listChartOfAccounts(db, c.get('organizationId'), actorOf(c))
      )
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/accounting/accounts', tag: 'Accounting & Ledger',
      summary: 'Created COA or Bank/Cash account with optional opening balance', status: 201, body: createAccountSchema, bodyRequired: true,
    }),
    async (c) => {
      const body = c.req.valid('json');
      const data = await createAccount(db, { ...body, ...writeActorOf(c), actorIsOrgAdmin: c.get('isOrgAdmin'), actorPermissions: c.get('permissions') });

      return c.json({ ok: true, ...data }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'patch', path: '/api/accounting/accounts/{id}', tag: 'Accounting & Ledger', summary: 'Updated COA or Bank/Cash account',
      params: idParamSchema, body: updateAccountSchema, bodyRequired: true,
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const body = c.req.valid('json');
      const data = await updateAccount(db, {
        ...body,
        accountId: id,
        organizationId: c.get('organizationId'),
        actorId: c.get('actorId'),
        actorIsOrgAdmin: c.get('isOrgAdmin'),
        actorPermissions: c.get('permissions'),
      });

      return c.json({ ok: true, ...data });
    }
  );

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/accounting/statements', tag: 'Accounting & Ledger',
      summary: 'Balanced Trial Balance, P&L (Accrual or Cash), Nominal Activities & Clearings', query: reportQuerySchema,
    }),
    async (c) => {
      const q = c.req.valid('query');
      const nominalPage = resolvePage(parseListPageQuery({ limit: c.req.query('limit'), offset: c.req.query('offset') }), 60);
      const statements = await getAccountingStatements(
        db,
        c.get('organizationId'),
        q.basis,
        q.businessUnitId || undefined,
        { fromDate: q.fromDate || undefined, toDate: q.toDate || undefined },
        actorOf(c),
        { limit: nominalPage.limit, offset: nominalPage.offset }
      );

      return c.json(statements);
    }
  );

  router.openapi(
    apiRoute({ method: 'get', path: '/api/accounting/journals', tag: 'Accounting & Ledger', summary: 'Recent journal entries and active nominals' }),
    async (c) => {
      const page = parseListPageQuery(c.req.query());
      const data = await listJournalEntriesAndAccounts(db, c.get('organizationId'), actorOf(c), { ...resolvePage(page), q: page.q, dateFrom: page.dateFrom, dateTo: page.dateTo });

      return c.json(data);
    }
  );

  router.openapi(
    apiRoute({
      method: 'get', path: '/api/accounting/journals/{id}', tag: 'Accounting & Ledger',
      summary: 'Full journal entry detail with debit and credit lines', params: idParamSchema,
    }),
    async (c) => c.json(await getJournalEntryDetail(db, c.get('organizationId'), c.req.valid('param').id, actorOf(c)))
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/accounting/journals', tag: 'Accounting & Ledger', summary: 'Posted balanced manual journal voucher (JN)',
      status: 201, body: createManualJournalSchema.and(documentDraftPostingSchema),
    }),
    async (c) => {
      const body = c.req.valid('json');
      const { journal, replayed } = await postManualJournal(db, { ...body, ...writeActorOf(c) });

      return c.json({ ok: true, journal, replayed }, 201);
    }
  );

  router.openapi(
    apiRoute({
      method: 'post', path: '/api/accounting/journals/{id}/reverse', tag: 'Accounting & Ledger',
      summary: 'Posted reversing entry and transitioned original to reversed', status: 201, params: idParamSchema, body: reverseJournalSchema,
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const body = c.req.valid('json');
      const { reversal, replayed } = await reverseJournalEntry(db, { ...body, journalId: id, ...writeActorOf(c) });

      return c.json({ ok: true, reversal, replayed }, 201);
    }
  );

  return router;
}
