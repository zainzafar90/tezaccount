import { optionValuesKey, type ProductFamilyOption } from '@tezaccount/shared';
import type { SearchProductHit } from './masters-search.api';
import type { ProductFamilyDto, ProductFamilyMemberDto } from './product-families.queries';

export type MatrixAdderMode = 'sale' | 'purchase' | 'transfer';

export interface MatrixLinePick {
  member: ProductFamilyMemberDto;
  familyName: string;
  qty: number;
}

export interface MatrixGridLayout {
  rowOption: ProductFamilyOption;
  colOption: ProductFamilyOption | null;
  sliceOption: ProductFamilyOption | null;
  activeSlice: string | null;
  cellFor: (rowValue: string, colValue: string | null) => ProductFamilyMemberDto | undefined;
}

export function memberToSearchProductHit(member: ProductFamilyMemberDto, familyName?: string): SearchProductHit {
  return {
    id: member.id,
    code: member.code,
    sku: member.sku,
    barcode: member.barcode,
    name: member.name,
    productType: member.productType,
    categoryId: member.categoryId,
    familyId: undefined,
    familyName: familyName ?? null,
    optionValues: member.optionValues,
    defaultBusinessUnitId: member.defaultBusinessUnitId,
    salePrice: member.salePrice,
    salePriceMinor: member.salePriceMinor,
    itemDiscountBps: member.itemDiscountBps,
    purchaseCost: member.purchaseCost,
    lowStockThreshold: member.lowStockThreshold,
    stockOnHand: member.stockOnHand,
    lots: [],
    status: member.status,
  };
}

export function buildMatrixGridLayout(family: ProductFamilyDto, requestedSlice?: string): MatrixGridLayout | null {
  const rowOption = family.options[0];

  if (!rowOption) {
    return null;
  }

  const colOption = family.options[1] ?? null;
  const sliceOption = family.options[2] ?? null;
  let activeSlice: string | null = null;

  if (sliceOption) {
    activeSlice = requestedSlice && sliceOption.values.includes(requestedSlice)
      ? requestedSlice
      : (sliceOption.values[0] ?? null);
  }

  const byCombo = new Map<string, ProductFamilyMemberDto>();

  for (const member of family.members) {
    if (member.status === 'active') {
      byCombo.set(optionValuesKey(member.optionValues), member);
    }
  }

  return {
    rowOption,
    colOption,
    sliceOption,
    activeSlice,
    cellFor(rowValue: string, colValue: string | null) {
      const target: Record<string, string> = { [rowOption.name]: rowValue };

      if (colOption && colValue !== null) {
        target[colOption.name] = colValue;
      }

      if (sliceOption && activeSlice !== null) {
        target[sliceOption.name] = activeSlice;
      }

      return byCombo.get(optionValuesKey(target));
    },
  };
}

export function collectMatrixPicks(family: ProductFamilyDto, qtyByProductId: Readonly<Record<string, string>>): MatrixLinePick[] {
  const picks: MatrixLinePick[] = [];

  for (const member of family.members) {
    if (member.status !== 'active') {
      continue;
    }

    const raw = (qtyByProductId[member.id] ?? '').trim();

    if (!raw) {
      continue;
    }

    const parsed = Number(raw);

    if (Number.isFinite(parsed) && parsed > 0) {
      picks.push({ member, familyName: family.name, qty: parsed });
    }
  }

  return picks;
}

export function mergeMatrixRows<TRow extends { productId: string; qty: string }>(
  existing: readonly TRow[],
  picks: readonly MatrixLinePick[],
  createRow: (pick: MatrixLinePick, index: number) => TRow,
  isBlankRow: (row: TRow) => boolean
): TRow[] {
  if (picks.length === 0) {
    return [...existing];
  }

  const next = existing.filter((row) => !isBlankRow(row));
  const indexByProduct = new Map<string, number>();

  next.forEach((row, idx) => {
    if (row.productId && !indexByProduct.has(row.productId)) {
      indexByProduct.set(row.productId, idx);
    }
  });

  picks.forEach((pick, idx) => {
    const existingIdx = indexByProduct.get(pick.member.id);

    if (existingIdx !== undefined) {
      const current = next[existingIdx];

      if (current) {
        const summed = (Number(current.qty) || 0) + pick.qty;

        next[existingIdx] = { ...current, qty: String(summed) };
      }

      return;
    }

    indexByProduct.set(pick.member.id, next.length);
    next.push(createRow(pick, idx));
  });

  return next;
}
