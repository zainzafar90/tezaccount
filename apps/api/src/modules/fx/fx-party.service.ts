import { and, eq } from 'drizzle-orm';
import { assertEntryDateUnlocked, fxReviewMachine, transition } from '@tezaccount/accounting-core';
import { auditLogs, fxReviewRequests as review, withTenantTx, type TezAccountDb, type TezAccountTx } from '@tezaccount/db';
import type { FxPartyDecision, FxPartySelection, FxPartySubmission, RunMonthEndRevaluationInput } from '@tezaccount/shared';
import { DomainError, ForbiddenError, NotFoundError, StateConflictError } from '../../infra/errors.js';
import { runIdempotentTx } from '../../infra/idempotency.js';
import { resolveTenantDefaultsTx, todayIsoDate } from '../../infra/tenant-context.js';
import { resolveActorLockPolicyTx } from '../ledger/journal-writer.js';
import { planFxTx, requireCurrentFxPreview } from './fx-plan.js';
import { postFxPlanTx } from './fx-posting.js';

interface FxActor {
  organizationId: string;
  actorId: string;
  idempotencyKey: string;
}

async function checkRequesterDates(tx: TezAccountTx, org: string, requester: string, selection: FxPartySelection) {
  const policy = await resolveActorLockPolicyTx(tx, org, requester);

  if (policy) {
    const today = todayIsoDate();

    assertEntryDateUnlocked(selection.revaluationDate, policy, today);
    assertEntryDateUnlocked(selection.reversalDate, policy, today);
  }
}

export function previewFx(
  db: TezAccountDb, organizationId: string, selection: FxPartySelection | RunMonthEndRevaluationInput, canViewBanks = false
) {
  return withTenantTx(db, organizationId, async tx => {
    const plan = await planFxTx(tx, organizationId, selection, { canViewBanks });

    return plan.preview;
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}

export function submitPartyFx(db: TezAccountDb, actor: FxActor, input: FxPartySubmission) {
  const { organizationId, actorId, idempotencyKey } = actor;

  return withTenantTx(db, organizationId, async tx => {
    const { result, replayed } = await runIdempotentTx(tx, {
      organizationId, idempotencyKey, requestPayload: { actorId, input }, scope: 'POST:/api/fx/party/submit',
      execute: async () => {
        const { selection, fingerprint } = input;
        const plan = await planFxTx(tx, organizationId, selection, { lock: true });
        const { preview } = plan;

        requireCurrentFxPreview(plan, fingerprint);

        if (preview.mode === 'preview') {
          throw new ForbiddenError('Revaluation is preview-only for these parties');
        }

        if (plan.entries.every(row => row.gainLossMinor === 0n)) {
          throw new DomainError('No FX difference to post', 400, 'NO_FX_DELTA');
        }

        if (preview.mode === 'post') {
          const batch = await postFxPlanTx(tx, organizationId, actorId, selection, plan);

          return { status: 'posted' as const, batch };
        }

        await checkRequesterDates(tx, organizationId, actorId, selection);

        const [request] = await tx.insert(review).values({
          organizationId, requestedBy: actorId, selection, fingerprint, preview,
        }).onConflictDoNothing().returning({ id: review.id });

        if (!request) {
          throw new StateConflictError('This revaluation is already awaiting approval');
        }

        await tx.insert(auditLogs).values({
          organizationId, actorId, eventType: 'create', entityType: 'fx_review', entityId: request.id, diffJson: { fingerprint },
        });

        return { status: 'pending' as const, id: request.id };
      },
    });

    return { ...result, replayed };
  });
}

export function decidePartyFx(db: TezAccountDb, actor: FxActor, input: FxPartyDecision) {
  const { organizationId, actorId, idempotencyKey } = actor;

  return withTenantTx(db, organizationId, async tx => {
    const { result, replayed } = await runIdempotentTx(tx, {
      organizationId, idempotencyKey, requestPayload: { actorId, input }, scope: 'POST:/api/fx/party/decide',
      execute: async () => {
        const match = and(eq(review.organizationId, organizationId), eq(review.id, input.id));
        const [request] = await tx.select().from(review).where(match).for('update');
        const { branchId } = await resolveTenantDefaultsTx(tx, organizationId);

        if (!request || request.preview.branchId !== branchId) {
          throw new NotFoundError('Revaluation request not found');
        }

        if (request.requestedBy === actorId) {
          throw new ForbiddenError('A different member must review the revaluation');
        }

        const approve = input.decision === 'approve';
        const reason = approve ? null : input.reason;
        const plan = approve ? await planFxTx(tx, organizationId, request.selection, { lock: true }) : null;

        if (plan) {
          requireCurrentFxPreview(plan, request.fingerprint);
          await checkRequesterDates(tx, organizationId, request.requestedBy, request.selection);
        }

        const next = transition(fxReviewMachine, request.status, approve ? 'APPROVE' : 'REJECT', {
          independent: request.requestedBy !== actorId, current: plan?.preview.mode === 'approval', reason: Boolean(reason),
        });
        const batch = plan ? await postFxPlanTx(tx, organizationId, actorId, request.selection, plan) : null;
        const [updated] = await tx.update(review).set({
          status: next.to, decidedBy: actorId, decidedAt: new Date(), reason, vouchers: batch?.entries ?? null,
        }).where(and(match, eq(review.status, next.from))).returning({ id: review.id });

        if (!updated) {
          throw new StateConflictError('Revaluation already decided');
        }

        await tx.insert(auditLogs).values({
          organizationId, actorId, eventType: input.decision, entityType: 'fx_review', entityId: request.id,
          diffJson: { fingerprint: request.fingerprint, reason, count: batch?.count },
        });

        return { status: next.to, batch };
      },
    });

    return { ...result, replayed };
  });
}
