import { and, eq } from 'drizzle-orm';
import { productFamilies, products, type TezAccountTx } from '@tezaccount/db';
import {
  applyFamilyOptionEdit, normalizeFamilyOptions, type FamilyOptionEdit, type ProductFamilyOption,
} from '@tezaccount/shared';
import { DomainError, NotFoundError, StateConflictError } from '../../infra/errors.js';

export async function addFamilyOptionValuesTx(
  tx: TezAccountTx,
  organizationId: string,
  family: typeof productFamilies.$inferSelect,
  optionName: string,
  values: readonly string[]
) {
  const idx = family.options.findIndex((o) => o.name.toLowerCase() === optionName.toLowerCase());

  if (idx === -1) {
    throw new NotFoundError(`Option "${optionName}" not found`);
  }

  const nextOptions: ProductFamilyOption[] = family.options.map((opt, i) => {
    if (i !== idx) {
      return opt;
    }

    const existingLower = new Set(opt.values.map((v) => v.toLowerCase()));

    return { ...opt, values: [...opt.values, ...values.filter((v) => !existingLower.has(v.toLowerCase()))] };
  });
  const validated = normalizeFamilyOptions(nextOptions);

  if (!validated.ok) {
    throw new DomainError(validated.error, 400, 'INVALID_FAMILY_OPTIONS');
  }

  const [updated] = await tx.update(productFamilies).set({ options: validated.value })
    .where(and(eq(productFamilies.organizationId, organizationId), eq(productFamilies.id, family.id))).returning();

  return updated;
}

export async function applyFamilyOptionEditTx(
  tx: TezAccountTx,
  organizationId: string,
  family: typeof productFamilies.$inferSelect,
  members: Array<typeof products.$inferSelect>,
  edit: FamilyOptionEdit
) {
  const pairs = members.filter((m) => m.optionValues).map((m) => ({ id: m.id, optionValues: m.optionValues ?? {} }));
  const edited = applyFamilyOptionEdit(family.options, pairs, edit);

  if (!edited.ok) {
    throw edited.error.includes('duplicate Option Value combinations')
      ? new StateConflictError(edited.error)
      : new DomainError(edited.error, 400, 'INVALID_FAMILY_EDIT');
  }

  const [updated] = await tx.update(productFamilies).set({ options: edited.value.options })
    .where(and(eq(productFamilies.organizationId, organizationId), eq(productFamilies.id, family.id))).returning();

  for (const member of edited.value.members) {
    await tx.update(products).set({ optionValues: member.optionValues })
      .where(and(eq(products.organizationId, organizationId), eq(products.id, member.id)));
  }

  return { family: updated, updatedCount: edited.value.members.length };
}
