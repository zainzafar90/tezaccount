import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import {
  products, quotationBillingRequests as requests, quotationPolicies, salesOrderLines as l, salesOrders as q,
  withTenantTx, type TezAccountDb, type TezAccountTx,
} from '@tezaccount/db';
import { billingPolicySchema, defaultBillingPolicy, minorToDecimalString } from '@tezaccount/shared';
import { ForbiddenError, NotFoundError, StateConflictError } from '../../infra/errors.js';
import { hasActorPermission, type AuthenticatedContext } from '../../infra/tenant-context.js';

export function billingPermissions(actor: AuthenticatedContext) {
  const allowed = (scope: string, action: string) => actor.isOrgAdmin || (actor.permissions
    ? hasActorPermission(actor, scope, action)
    : ['owner', 'manager'].includes(actor.actorRole));
  const canApprove = allowed('sales_quotations', 'approve');

  return {
    canManage: Boolean(actor.isOrgAdmin || actor.actorRole === 'owner') && allowed('org_profile', 'modify'),
    canRequest: canApprove || allowed('sales_quotations', 'modify'),
    canApprove,
    canInvoice: canApprove && allowed('sales_invoices', 'add'),
    canOrder: canApprove && allowed('sales_orders', 'add'),
  };
}

export function requireBillingAccess(permitted: boolean) {
  if (!permitted) {
    throw new ForbiddenError('Quotation billing permission required');
  }
}

export async function currentPolicy(tx: TezAccountTx, organizationId: string) {
  const [row] = await tx.select().from(quotationPolicies)
    .where(eq(quotationPolicies.organizationId, organizationId)).for('share');

  return row ? billingPolicySchema.parse(row.policy) : defaultBillingPolicy;
}

export function staleBilling(): never {
  throw new StateConflictError('Quotation or billing policy changed. Reload the Quotation.', 'QUOTATION_BILLING_STALE');
}

export async function quoteTerms(tx: TezAccountTx, organizationId: string, id: string, lock: boolean) {
  const query = tx.select().from(q).where(and(eq(q.id, id), eq(q.organizationId, organizationId), eq(q.docType, 'SQ')));
  const [quote] = await (lock ? query.for('update') : query);

  if (!quote) {
    throw new NotFoundError('Quotation not found');
  }

  if (!['in_progress', 'accepted'].includes(quote.status)) {
    staleBilling();
  }

  const lines = await tx.select({
    lineId: l.id, qty: l.qtyOrdered, price: l.unitPriceMinor, product: products.name, code: products.code,
  }).from(l).innerJoin(products, and(eq(products.id, l.productId), eq(products.organizationId, organizationId)))
    .where(and(eq(l.organizationId, organizationId), eq(l.orderId, id))).orderBy(asc(l.lineNo));
  const policy = await currentPolicy(tx, organizationId);
  const [active] = await tx.select().from(requests).where(and(
    eq(requests.organizationId, organizationId), eq(requests.quoteId, quote.id),
    eq(requests.quoteVersion, quote.version), eq(requests.policy, policy), inArray(requests.state, ['pending', 'authorized'])
  )).orderBy(desc(requests.createdAt)).limit(1);

  return {
    quote, policy, active,
    lines: lines.map(({ price, ...line }) => ({ ...line, unitPrice: minorToDecimalString(price) })),
  };
}

export function billingDetails(db: TezAccountDb, actor: AuthenticatedContext, id?: string) {
  const access = billingPermissions(actor);

  return withTenantTx(db, actor.organizationId, async tx => {
    if (!id) {
      return { policy: await currentPolicy(tx, actor.organizationId), ...access };
    }

    const { quote, policy, lines, active } = await quoteTerms(tx, actor.organizationId, id, false);

    return {
      ...access, policy, quoteVersion: quote.version, lines,
      active: active ? {
        id: active.id, state: active.state, lines: active.terms, reason: active.reason,
        mine: active.requester === actor.actorId, outcome: active.outcome,
      } : null,
    };
  });
}
