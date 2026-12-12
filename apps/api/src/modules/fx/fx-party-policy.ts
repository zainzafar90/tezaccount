import { and, eq } from 'drizzle-orm';
import { organizations, auditLogs, withTenantTx, type TezAccountTx, type TezAccountDb } from '@tezaccount/db';
import { fxPartyModeSchema, type FxPartyPolicy } from '@tezaccount/shared';
import { NotFoundError, StateConflictError } from '../../infra/errors.js';

export async function fxModesTx(tx: TezAccountTx, organizationId: string, lock = false) {
  const query = tx.select({
    supplier: organizations.fxSupplierMode,
    customer: organizations.fxCustomerMode,
  }).from(organizations).where(eq(organizations.id, organizationId));
  const [org] = await (lock ? query.for('share') : query);

  if (!org) {
    throw new NotFoundError('Organization not found');
  }

  return {
    supplier: fxPartyModeSchema.parse(org.supplier),
    customer: fxPartyModeSchema.parse(org.customer),
  };
}

export function saveFxPartyPolicy(
  db: TezAccountDb, organizationId: string, actorId: string, input: FxPartyPolicy
) {
  return withTenantTx(db, organizationId, async tx => {
    const column = input.partyType === 'customer' ? 'fxCustomerMode' : 'fxSupplierMode';
    const [updated] = await tx.update(organizations).set({ [column]: input.mode, updatedAt: new Date() })
      .where(and(eq(organizations.id, organizationId), eq(organizations[column], input.previousMode)))
      .returning({ id: organizations.id });

    if (!updated) {
      throw new StateConflictError('FX policy changed. Reload the settings before saving.');
    }

    await tx.insert(auditLogs).values({
      organizationId, actorId, entityType: 'fx_party_policy', entityId: organizationId,
      eventType: 'update', diffJson: input,
    });

    return fxModesTx(tx, organizationId);
  });
}
