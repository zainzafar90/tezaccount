import { withTenantTx, type TezAccountDb } from '@tezaccount/db';
import type { RunMonthEndRevaluationInput } from '@tezaccount/shared';
import { runIdempotentTx } from '../../infra/idempotency.js';
import { planFxTx, requireCurrentFxPreview } from './fx-plan.js';
import { postFxPlanTx } from './fx-posting.js';

export { listFxExposures } from './fx-exposures.query.js';

export async function runMonthEndFxRevaluation(
  db: TezAccountDb,
  input: RunMonthEndRevaluationInput & {
    organizationId: string;
    actorId?: string;
    canViewBanks?: boolean;
    idempotencyKey?: string;
    requirePreview?: boolean;
  }
) {
  return withTenantTx(db, input.organizationId, async tx => {
    const { organizationId, actorId, canViewBanks, idempotencyKey, requirePreview, ...payload } = input;
    const { result, replayed } = await runIdempotentTx(tx, {
      organizationId, scope: 'POST:/api/fx/revalue-month-end', idempotencyKey,
      requestPayload: { ...payload, actorId, canViewBanks }, statusCode: 201,
      execute: async () => {
        const plan = await planFxTx(tx, organizationId, payload, { canViewBanks: canViewBanks !== false, lock: true });

        if ((requirePreview && plan.entries.length) || payload.fingerprint) {
          requireCurrentFxPreview(plan, payload.fingerprint);
        }

        return postFxPlanTx(tx, organizationId, actorId, payload, plan);
      },
    });

    return { batch: result, replayed };
  });
}
