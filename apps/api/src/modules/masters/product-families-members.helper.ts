import { and, eq, inArray } from 'drizzle-orm';
import { products, type TezAccountTx } from '@tezaccount/db';
import {
  canonicalizeOptionValues, normalizeFamilyOptions, optionValuesKey, WARRANTY_CAP_POLICIES,
  type FamilyGenerateItemInput, type FamilyProductDefaultsInput,
  type OptionValuesRecord, type ProductFamilyOption, type WarrantyCapPolicy,
} from '@tezaccount/shared';
import { DomainError, NotFoundError, StateConflictError } from '../../infra/errors.js';
import type { MastersActorContext } from './masters-access.helper.js';
import { assertActiveBrand } from './product-brands.service.js';
import {
  assertCategoryTx, assertSupplierTx, resolveBaseUomIdTx, resolveDefaultUnitIdTx, resolveProductMinor,
} from './product-masters.helpers.js';

export interface FamilyActor extends MastersActorContext {
  organizationId: string;
  idempotencyKey?: string;
}

export function assertValidOptions(raw: readonly ProductFamilyOption[]): ProductFamilyOption[] {
  const result = normalizeFamilyOptions(raw);

  if (!result.ok) {
    throw new DomainError(result.error, 400, 'INVALID_FAMILY_OPTIONS');
  }

  return result.value;
}

export function validateBatchOptionValues(
  options: readonly ProductFamilyOption[],
  rawItems: ReadonlyArray<{ optionValues: Record<string, string> }>,
  existingKeys: ReadonlySet<string> = new Set()
): OptionValuesRecord[] {
  const seen = new Set(existingKeys);
  const out: OptionValuesRecord[] = [];

  for (const item of rawItems) {
    const canonical = canonicalizeOptionValues(options, item.optionValues);

    if (!canonical.ok) {
      throw new DomainError(canonical.error, 400, 'INVALID_OPTION_VALUES');
    }

    const key = optionValuesKey(canonical.value);

    if (seen.has(key)) {
      throw new StateConflictError('Duplicate Option Value combination in Product Family');
    }

    seen.add(key);
    out.push(canonical.value);
  }

  return out;
}

export function defaultProductShapeFrom(member: typeof products.$inferSelect | undefined): FamilyProductDefaultsInput {
  const policy: WarrantyCapPolicy = WARRANTY_CAP_POLICIES.find((p) => p === member?.warrantyCapPolicy) ?? 'capped_by_supplier';

  return {
    productType: member?.productType === 'service' || member?.productType === 'assembly' ? member.productType : 'stock',
    categoryId: member?.categoryId ?? null,
    brandId: member?.brandId ?? null,
    defaultBusinessUnitId: member?.defaultBusinessUnitId ?? undefined,
    baseUomId: member?.baseUomId ?? undefined,
    preferredSupplierId: member?.preferredSupplierId ?? null,
    lowStockThreshold: member?.lowStockThreshold ?? 0,
    trackLots: member?.trackLots ?? true,
    trackSerials: member?.trackSerials ?? false,
    trackShelfExpiry: member?.trackShelfExpiry ?? false,
    defaultShelfLifeDays: member?.defaultShelfLifeDays ?? null,
    defaultSupplierWarrantyDays: member?.defaultSupplierWarrantyDays ?? null,
    defaultCustomerWarrantyDays: member?.defaultCustomerWarrantyDays ?? null,
    warrantyCapPolicy: policy,
    supplierWarrantyBufferDays: member?.supplierWarrantyBufferDays ?? 0,
    hsCode: member?.hsCode ?? undefined,
  };
}

export async function insertFamilyMembersTx(
  tx: TezAccountTx,
  params: {
    organizationId: string;
    familyId: string;
    options: readonly ProductFamilyOption[];
    defaults: FamilyProductDefaultsInput;
    items: readonly FamilyGenerateItemInput[];
    enforcedBaseUomId?: string | null;
    existingKeys?: ReadonlySet<string>;
  }
) {
  const { organizationId, familyId, options, defaults, items, enforcedBaseUomId, existingKeys } = params;
  const seenCodes = new Set<string>();

  for (const item of items) {
    const upper = item.code.toUpperCase();

    if (seenCodes.has(upper)) {
      throw new StateConflictError(`Duplicate Product code "${item.code}" in batch`);
    }

    seenCodes.add(upper);
  }

  const canonicalValues = validateBatchOptionValues(options, items, existingKeys);
  const unitId = await resolveDefaultUnitIdTx(tx, organizationId, defaults.defaultBusinessUnitId);
  const uomId = await resolveBaseUomIdTx(tx, organizationId, defaults.baseUomId ?? enforcedBaseUomId ?? undefined);

  if (enforcedBaseUomId && uomId !== enforcedBaseUomId) {
    throw new DomainError('All Products in a Product Family must share one base UOM', 400, 'FAMILY_UOM_MISMATCH');
  }

  await assertSupplierTx(tx, organizationId, defaults.preferredSupplierId);
  await assertCategoryTx(tx, organizationId, defaults.categoryId);
  await assertActiveBrand(tx, organizationId, defaults.brandId);

  const valuesToInsert = items.map((item, idx) => ({
    organizationId, familyId, optionValues: canonicalValues[idx],
    code: item.code, sku: item.sku?.trim() ? item.sku.trim() : item.code,
    barcode: item.barcode?.trim() ? item.barcode.trim() : null, hsCode: defaults.hsCode ?? null,
    customFields: [] as string[], name: item.name, productType: defaults.productType,
    categoryId: defaults.categoryId ?? null, brandId: defaults.brandId ?? null,
    defaultBusinessUnitId: unitId, baseUomId: uomId,
    salePriceMinor: resolveProductMinor(item.salePriceMinor, item.salePriceMajor, 0n),
    purchaseCostMinor: resolveProductMinor(item.purchaseCostMinor, item.purchaseCostMajor, 0n),
    lowStockThreshold: defaults.lowStockThreshold, preferredSupplierId: defaults.preferredSupplierId ?? null,
    trackLots: defaults.trackLots, trackSerials: defaults.trackSerials, trackShelfExpiry: defaults.trackShelfExpiry,
    defaultShelfLifeDays: defaults.defaultShelfLifeDays ?? null,
    defaultSupplierWarrantyDays: defaults.defaultSupplierWarrantyDays ?? null,
    defaultCustomerWarrantyDays: defaults.defaultCustomerWarrantyDays ?? null,
    warrantyCapPolicy: defaults.warrantyCapPolicy, supplierWarrantyBufferDays: defaults.supplierWarrantyBufferDays,
  }));

  return tx.insert(products).values(valuesToInsert).returning();
}

export async function attachProductsToFamilyTx(
  tx: TezAccountTx,
  params: {
    organizationId: string;
    familyId: string;
    options: readonly ProductFamilyOption[];
    members: ReadonlyArray<{ productId: string; optionValues: Record<string, string> }>;
    enforcedBaseUomId?: string | null;
    existingKeys?: ReadonlySet<string>;
  }
) {
  const { organizationId, familyId, options, members, enforcedBaseUomId, existingKeys } = params;
  const ids = members.map((m) => m.productId);

  if (new Set(ids).size !== ids.length) {
    throw new DomainError('Duplicate Product selected for grouping', 400, 'DUPLICATE_MEMBER');
  }

  const canonicalValues = validateBatchOptionValues(options, members, existingKeys);
  const locked = await tx
    .select({ id: products.id, familyId: products.familyId, baseUomId: products.baseUomId })
    .from(products)
    .where(and(eq(products.organizationId, organizationId), inArray(products.id, ids)))
    .orderBy(products.id)
    .for('update');

  if (locked.length !== ids.length) {
    throw new NotFoundError('One or more selected Products were not found');
  }

  if (locked.some((row) => row.familyId !== null)) {
    throw new StateConflictError('One or more selected Products already belong to a Product Family');
  }

  const uoms = new Set([...(enforcedBaseUomId ? [enforcedBaseUomId] : []), ...locked.map((row) => row.baseUomId ?? '')]);

  if (uoms.size > 1) {
    throw new DomainError('All Products in a Product Family must share one base UOM', 400, 'FAMILY_UOM_MISMATCH');
  }

  for (let i = 0; i < members.length; i += 1) {
    const member = members[i];
    const vals = canonicalValues[i];

    if (member && vals) {
      await tx.update(products)
        .set({ familyId, optionValues: vals })
        .where(and(eq(products.organizationId, organizationId), eq(products.id, member.productId)));
    }
  }

  return ids;
}
