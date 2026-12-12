import { and, asc, eq } from 'drizzle-orm';
import { fxReviewRequests as review, withTenantTx, type TezAccountDb } from '@tezaccount/db';
import { minorToDecimalString, type FxPartyDesk, type FxPartyType } from '@tezaccount/shared';
import { resolveTenantDefaultsTx } from '../../infra/tenant-context.js';
import { collectFxExposuresTx } from './fx-exposures.query.js';
import { fxModesTx } from './fx-party-policy.js';

interface DeskInput {
  organizationId: string;
  actorId: string;
  asOfDate: string;
  partyType: FxPartyType;
  canApprove: boolean;
  canConfigure: boolean;
  canSubmit: boolean;
}

export function getFxPartyDesk(db: TezAccountDb, input: DeskInput): Promise<FxPartyDesk> {
  const { organizationId, actorId, asOfDate, partyType, canApprove, canConfigure, canSubmit } = input;

  return withTenantTx(db, organizationId, async tx => {
    const { branchId } = await resolveTenantDefaultsTx(tx, organizationId);
    const modes = await fxModesTx(tx, organizationId);
    const { exposures } = await collectFxExposuresTx(tx, organizationId, asOfDate, false, { partyType });
    const requests = await tx.select().from(review).where(and(
      eq(review.organizationId, organizationId), eq(review.status, 'pending'),
      canApprove ? undefined : eq(review.requestedBy, actorId)
    )).orderBy(asc(review.requestedAt));

    return {
      modes, canConfigure, canSubmit,
      positions: exposures.flatMap(exp => exp.partyId && exp.partyName ? [{
        partyId: exp.partyId, partyName: exp.partyName, currencyCode: exp.currencyCode,
        foreignBalance: exp.foreignDigits ? minorToDecimalString(exp.foreignBalanceMinor, exp.foreignDigits) : exp.foreignBalanceMinor.toString(),
      }] : []),
      pending: requests.filter(r => r.selection.partyType === partyType && r.preview.branchId === branchId)
        .map(r => ({
          id: r.id, selection: r.selection, preview: r.preview, own: r.requestedBy === actorId,
          canDecide: canApprove && r.requestedBy !== actorId,
        })),
    };
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}
