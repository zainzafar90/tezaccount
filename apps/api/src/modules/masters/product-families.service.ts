import { auditLogs, productFamilies, withTenantTx, type TezAccountDb } from '@tezaccount/db';
import type { GenerateProductFamilyInput, GroupProductFamilyInput } from '@tezaccount/shared';
import { DomainError, ForbiddenError } from '../../infra/errors.js';
import { runIdempotentTx } from '../../infra/idempotency.js';
import { serializeProduct } from './masters-serializers.helper.js';
import { canManageProductFamilies } from './product-families.query.js';
import {
  assertValidOptions, attachProductsToFamilyTx, insertFamilyMembersTx, type FamilyActor,
} from './product-families-members.helper.js';

export async function generateProductFamily(
  db: TezAccountDb,
  actor: FamilyActor,
  input: GenerateProductFamilyInput
) {
  if (!canManageProductFamilies(actor, 'add')) {
    throw new ForbiddenError('Product creation permission required');
  }

  const { organizationId, actorId, idempotencyKey } = actor;
  const options = assertValidOptions(input.options);

  return withTenantTx(db, organizationId, (tx) =>
    runIdempotentTx(tx, {
      organizationId, idempotencyKey, scope: 'POST:/api/masters/product-families/generate',
      requestPayload: input, statusCode: 201,
      execute: async () => {
        const [family] = await tx
          .insert(productFamilies)
          .values({ organizationId, name: input.name, options })
          .returning();

        if (!family) {
          throw new DomainError('Failed to create Product Family', 500, 'FAMILY_CREATE_FAILED');
        }

        const created = await insertFamilyMembersTx(tx, {
          organizationId, familyId: family.id, options, defaults: input.defaults, items: input.items,
        });

        await tx.insert(auditLogs).values({
          organizationId, actorId, eventType: 'create', entityType: 'product_family', entityId: family.id,
          diffJson: { name: family.name, options, productCount: created.length },
        });

        return {
          family: { id: family.id, name: family.name, options: family.options, updatedAt: family.updatedAt.toISOString() },
          products: created.map((row) => serializeProduct(row)),
        };
      },
    })
  );
}

export async function groupProductFamily(
  db: TezAccountDb,
  actor: FamilyActor,
  input: GroupProductFamilyInput
) {
  if (!canManageProductFamilies(actor, 'modify')) {
    throw new ForbiddenError('Product modification permission required');
  }

  const { organizationId, actorId, idempotencyKey } = actor;
  const options = assertValidOptions(input.options);

  return withTenantTx(db, organizationId, (tx) =>
    runIdempotentTx(tx, {
      organizationId, idempotencyKey, scope: 'POST:/api/masters/product-families/group',
      requestPayload: input, statusCode: 201,
      execute: async () => {
        const [family] = await tx
          .insert(productFamilies)
          .values({ organizationId, name: input.name, options })
          .returning();

        if (!family) {
          throw new DomainError('Failed to create Product Family', 500, 'FAMILY_CREATE_FAILED');
        }

        const ids = await attachProductsToFamilyTx(tx, {
          organizationId, familyId: family.id, options, members: input.members,
        });

        await tx.insert(auditLogs).values({
          organizationId, actorId, eventType: 'create', entityType: 'product_family', entityId: family.id,
          diffJson: { name: family.name, options, groupedProductIds: ids },
        });

        return {
          family: { id: family.id, name: family.name, options: family.options, updatedAt: family.updatedAt.toISOString() },
          count: ids.length,
        };
      },
    })
  );
}
