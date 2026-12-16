import { and, eq, inArray } from 'drizzle-orm';
import { auditLogs, productFamilies, products, withTenantTx, type TezAccountDb, type TezAccountTx } from '@tezaccount/db';
import { optionValuesKey, type ProductFamilyActionInput } from '@tezaccount/shared';
import { DomainError, ForbiddenError, NotFoundError } from '../../infra/errors.js';
import { runIdempotentTx } from '../../infra/idempotency.js';
import { serializeProduct } from './masters-serializers.helper.js';
import { canManageProductFamilies } from './product-families.query.js';
import {
  attachProductsToFamilyTx, defaultProductShapeFrom, insertFamilyMembersTx, type FamilyActor,
} from './product-families-members.helper.js';
import { addFamilyOptionValuesTx, applyFamilyOptionEditTx } from './product-families-options.helper.js';
import { resolveProductMinor } from './product-masters.helpers.js';

async function loadLockedFamilyTx(tx: TezAccountTx, organizationId: string, familyId: string) {
  const [family] = await tx
    .select()
    .from(productFamilies)
    .where(and(eq(productFamilies.organizationId, organizationId), eq(productFamilies.id, familyId)))
    .for('update');

  if (!family) {
    throw new NotFoundError('Product Family not found');
  }

  const members = await tx
    .select()
    .from(products)
    .where(and(eq(products.organizationId, organizationId), eq(products.familyId, familyId)))
    .orderBy(products.id)
    .for('update');

  return { family, members };
}

async function logFamilyAuditTx(
  tx: TezAccountTx, organizationId: string, actorId: string | undefined,
  familyId: string, eventType: string, diffJson: Record<string, unknown>
) {
  await tx.insert(auditLogs).values({
    organizationId, actorId, eventType, entityType: 'product_family', entityId: familyId, diffJson,
  });
}

export async function runProductFamilyAction(
  db: TezAccountDb, actor: FamilyActor, familyId: string, input: ProductFamilyActionInput
) {
  const perm = input.action === 'add_members' ? 'add' : 'modify';

  if (!canManageProductFamilies(actor, perm)) {
    throw new ForbiddenError('Product modification permission required');
  }

  const { organizationId, actorId, idempotencyKey } = actor;

  return withTenantTx(db, organizationId, (tx) =>
    runIdempotentTx(tx, {
      organizationId, idempotencyKey, scope: 'POST:/api/masters/product-families/:id/actions',
      requestPayload: { familyId, ...input },
      execute: async () => {
        const { family, members } = await loadLockedFamilyTx(tx, organizationId, familyId);
        const memberUomId = members.find((m) => m.baseUomId)?.baseUomId ?? null;
        const existingKeys = new Set(members.filter((m) => m.optionValues).map((m) => optionValuesKey(m.optionValues ?? {})));

        if (input.action === 'rename_family') {
          const [updated] = await tx.update(productFamilies).set({ name: input.name })
            .where(and(eq(productFamilies.organizationId, organizationId), eq(productFamilies.id, familyId))).returning();

          await logFamilyAuditTx(tx, organizationId, actorId, familyId, 'update', { action: input.action, from: family.name, to: input.name });

          return { ok: true, family: updated };
        }

        if (input.action === 'add_values') {
          const updated = await addFamilyOptionValuesTx(tx, organizationId, family, input.optionName, input.values);

          await logFamilyAuditTx(tx, organizationId, actorId, familyId, 'update', { action: input.action, optionName: input.optionName });

          return { ok: true, family: updated };
        }

        if (
          input.action === 'rename_option' || input.action === 'rename_value'
          || input.action === 'add_option' || input.action === 'remove_option'
        ) {
          const edited = await applyFamilyOptionEditTx(tx, organizationId, family, members, input);

          await logFamilyAuditTx(tx, organizationId, actorId, familyId, 'update', { action: input.action, affected: edited.updatedCount });

          return { ok: true, ...edited };
        }

        if (input.action === 'add_members') {
          const defaults = input.defaults ?? defaultProductShapeFrom(members[0]);
          const created = await insertFamilyMembersTx(tx, {
            organizationId, familyId, options: family.options, defaults, items: input.items,
            enforcedBaseUomId: memberUomId, existingKeys,
          });

          await logFamilyAuditTx(tx, organizationId, actorId, familyId, 'update', { action: input.action, addedCount: created.length });

          return { ok: true, products: created.map((row) => serializeProduct(row)) };
        }

        if (input.action === 'attach_products') {
          const ids = await attachProductsToFamilyTx(tx, {
            organizationId, familyId, options: family.options, members: input.members,
            enforcedBaseUomId: memberUomId, existingKeys,
          });

          await logFamilyAuditTx(tx, organizationId, actorId, familyId, 'update', { action: input.action, attachedIds: ids });

          return { ok: true, count: ids.length };
        }

        if (input.action === 'detach_member') {
          if (!members.some((m) => m.id === input.productId)) {
            throw new NotFoundError('Product is not a member of this Product Family');
          }

          await tx.update(products).set({ familyId: null, optionValues: null })
            .where(and(eq(products.organizationId, organizationId), eq(products.id, input.productId)));
          await logFamilyAuditTx(tx, organizationId, actorId, familyId, 'update', { action: input.action, productId: input.productId });

          return { ok: true, detachedProductId: input.productId };
        }

        if (input.action === 'bulk_price') {
          const hasSale = input.salePriceMinor !== undefined || input.salePriceMajor !== undefined;
          const hasCost = input.purchaseCostMinor !== undefined || input.purchaseCostMajor !== undefined;

          if (!hasSale && !hasCost) {
            throw new DomainError('Provide a Sale Price or Purchase Cost to apply', 400, 'MISSING_BULK_PRICE');
          }

          const memberIds = new Set(members.map((m) => m.id));
          const targetIds = input.productIds ?? members.filter((m) => m.status === 'active').map((m) => m.id);

          if (targetIds.length === 0 || targetIds.some((id) => !memberIds.has(id))) {
            throw new DomainError('Selected Products must belong to this Product Family', 400, 'INVALID_BULK_TARGETS');
          }

          const patch: Partial<typeof products.$inferInsert> = {};

          if (hasSale) {
            patch.salePriceMinor = resolveProductMinor(input.salePriceMinor, input.salePriceMajor, 0n);
          }

          if (hasCost) {
            patch.purchaseCostMinor = resolveProductMinor(input.purchaseCostMinor, input.purchaseCostMajor, 0n);
          }

          await tx.update(products).set(patch)
            .where(and(eq(products.organizationId, organizationId), inArray(products.id, targetIds)));
          await logFamilyAuditTx(tx, organizationId, actorId, familyId, 'update', { action: input.action, updatedCount: targetIds.length });

          return { ok: true, updatedCount: targetIds.length };
        }

        await tx.update(products).set({ familyId: null, optionValues: null })
          .where(and(eq(products.organizationId, organizationId), eq(products.familyId, familyId)));
        await tx.delete(productFamilies)
          .where(and(eq(productFamilies.organizationId, organizationId), eq(productFamilies.id, familyId)));
        await logFamilyAuditTx(tx, organizationId, actorId, familyId, 'delete', { action: 'ungroup', name: family.name, detachedCount: members.length });

        return { ok: true, detachedCount: members.length };
      },
    })
  );
}
