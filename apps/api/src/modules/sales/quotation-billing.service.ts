import { and, eq, sql } from 'drizzle-orm';
import { billingMachine, quotationExcess, transition } from '@tezaccount/accounting-core';
import {
  auditLogs, quotationBillingRequests as requests, quotationPolicies, withTenantTx, type TezAccountDb, type TezAccountTx,
} from '@tezaccount/db';
import { toMinor, type BillingPolicy, type BillingAction, type BillingTerms } from '@tezaccount/shared';
import { DomainError, ForbiddenError, StateConflictError } from '../../infra/errors.js';
import { runIdempotentTx } from '../../infra/idempotency.js';
import type { AuthenticatedContext } from '../../infra/tenant-context.js';
import { canOverrideInvoicePrice, loadActorInvoicePolicyTx, type InvoicePriceActor } from './invoice-guard.helper.js';
import { billingPermissions, quoteTerms, requireBillingAccess, staleBilling } from './quotation-billing-context.js';

type Review = Exclude<BillingAction, { action: 'invoice' | 'order' }>;

export async function enforceChangePrice(
  tx: TezAccountTx, actor: InvoicePriceActor & { organizationId: string }, original: BillingTerms[], terms: BillingTerms[]
) {
  const prices = new Map(original.map(line => [line.lineId, toMinor(line.unitPrice)]));

  if (terms.some(line => prices.get(line.lineId) !== toMinor(line.unitPrice))) {
    const invoicePolicy = await loadActorInvoicePolicyTx(tx, actor.organizationId, actor.actorId);

    if (!canOverrideInvoicePrice(actor, invoicePolicy)) {
      throw new ForbiddenError('Price override permission required');
    }
  }
}

export function saveBillingPolicy(db: TezAccountDb, actor: AuthenticatedContext, input: BillingPolicy, idempotencyKey?: string) {
  requireBillingAccess(billingPermissions(actor).canManage);
  const { actorId, organizationId } = actor;

  return withTenantTx(db, organizationId, async tx => {
    const { result } = await runIdempotentTx(tx, {
      organizationId, scope: 'quotation_billing_policy', idempotencyKey, statusCode: 200,
      requestPayload: { actorId, input },
      execute: async () => {
        const policy = { ...input, version: input.version + 1 };
        const [saved] = input.version === 0
          ? await tx.insert(quotationPolicies).values({ organizationId, policy }).onConflictDoNothing().returning()
          : await tx.update(quotationPolicies).set({ policy }).where(and(
            eq(quotationPolicies.organizationId, organizationId), sql`(${quotationPolicies.policy}->>'version')::integer = ${input.version}`
          )).returning();

        if (!saved) {
          staleBilling();
        }

        await tx.insert(auditLogs).values({
          organizationId, actorId, entityId: organizationId, eventType: 'update', entityType: 'quotation_policy', diffJson: policy,
        });

        return { policy };
      },
    });

    return result;
  });
}

export function reviewQuoteBilling(db: TezAccountDb, actor: AuthenticatedContext, quoteId: string, input: Review, idempotencyKey?: string) {
  const { actorId, organizationId } = actor;
  const access = billingPermissions(actor);

  requireBillingAccess(access.canRequest);

  return withTenantTx(db, organizationId, async tx => {
    const { result } = await runIdempotentTx(tx, {
      organizationId, scope: 'quotation_billing_request', idempotencyKey, statusCode: 200,
      requestPayload: { actorId, quoteId, input },
      execute: async () => {
        const { quote, lines, policy, active } = await quoteTerms(tx, organizationId, quoteId, true);

        if (input.action === 'request') {
          if (active || quote.version !== input.quoteVersion || policy.version !== input.policyVersion) {
            staleBilling();
          }

          const outcome = quotationExcess(policy, lines, input.lines);

          if (outcome === 'strict') {
            throw new StateConflictError('Quoted quantity or price exceeds the permitted tolerance', 'QUOTATION_BILLING_LIMIT');
          }

          if (outcome === 'invalid' || outcome === 'same' || !input.acknowledged) {
            throw new DomainError('Confirm an increase to the existing Quotation lines', 400, 'INVALID_QUOTATION_INCREASE');
          }

          await enforceChangePrice(tx, actor, lines, input.lines);

          const requiresReview = outcome === 'approval' || (outcome === 'warning' && !access.canApprove);
          const state = requiresReview ? 'pending' : transition(billingMachine, 'pending', 'authorize', { independent: false }).to;
          const [saved] = await tx.insert(requests).values({
            organizationId, quoteId, quoteVersion: quote.version, requester: actorId, reason: input.reason,
            policy, terms: input.lines, original: lines.map(({ lineId, unitPrice, qty }) => ({ lineId, unitPrice, qty })),
            outcome, state,
          }).returning();

          if (!saved) {
            staleBilling();
          }

          await tx.insert(auditLogs).values({
            organizationId, actorId, entityId: quoteId, entityType: 'quotation_billing', eventType: 'request',
            diffJson: { requestId: saved.id, state, outcome, policyVersion: policy.version, acknowledged: true },
          });

          return { id: saved.id, state };
        }

        if (!active || active.id !== input.requestId) {
          staleBilling();
        }

        const independent = active.requester !== actorId;
        const withdrawal = input.action === 'withdraw';

        requireBillingAccess(withdrawal ? !independent : independent && access.canApprove);

        if (input.action === 'approve') {
          await enforceChangePrice(tx, actor, lines, active.terms);
        }

        const state = transition(billingMachine, active.state, input.action, { independent }).to;

        await tx.update(requests).set({ state, reviewer: withdrawal || active.state === 'authorized' ? active.reviewer : actorId })
          .where(and(eq(requests.organizationId, organizationId), eq(requests.id, active.id)));
        await tx.insert(auditLogs).values({
          organizationId, actorId, entityId: quoteId, entityType: 'quotation_billing', eventType: input.action,
          diffJson: { requestId: active.id, state },
        });

        return { id: active.id, state };
      },
    });

    return result;
  });
}
