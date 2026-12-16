import { and, asc, eq, gt, inArray, isNotNull, ne, sql } from 'drizzle-orm';
import {
  inventoryCostLayers, productFamilies, products, warehouses, withTenantTx,
  type TezAccountDb,
} from '@tezaccount/db';
import { minorToNumber, type OptionValuesRecord, type ProductFamilyOption } from '@tezaccount/shared';
import { ForbiddenError } from '../../infra/errors.js';
import { hasActorPermission } from '../../infra/tenant-context.js';
import { isCostHiddenForActorTx } from '../pdf/pdf-access.helper.js';
import { canReadProducts, type MastersActorContext } from './masters-access.helper.js';

export interface ProductFamilyMemberDto {
  id: string;
  code: string;
  sku: string | null;
  barcode: string | null;
  name: string;
  productType: string;
  categoryId: string | null;
  brandId: string | null;
  defaultBusinessUnitId: string | null;
  baseUomId: string | null;
  salePriceMinor: string;
  salePrice: number;
  purchaseCostMinor: string;
  purchaseCost: number;
  itemDiscountBps: number;
  lowStockThreshold: number;
  trackSerials: boolean;
  stockOnHand: number;
  status: string;
  optionValues: OptionValuesRecord;
}

export interface ProductFamilyDto {
  id: string;
  name: string;
  options: ProductFamilyOption[];
  updatedAt: string;
  memberCount: number;
  activeMemberCount: number;
  baseUomId: string | null;
  categoryIds: string[];
  members: ProductFamilyMemberDto[];
}

export function canManageProductFamilies(actor: MastersActorContext, action: 'add' | 'modify'): boolean {
  if (actor.permissions !== undefined || actor.isOrgAdmin) {
    return hasActorPermission(actor, 'products', action);
  }

  return actor.actorRole === 'owner' || actor.actorRole === 'manager';
}

export function listProductFamilies(db: TezAccountDb, org: string, actor: MastersActorContext, warehouseId?: string) {
  if (!canReadProducts(actor) && !canManageProductFamilies(actor, 'modify')) {
    throw new ForbiddenError('Product access required');
  }

  const canCreate = canManageProductFamilies(actor, 'add');
  const canManage = canManageProductFamilies(actor, 'modify');

  return withTenantTx(
    db,
    org,
    async (tx) => {
      const hideCost = await isCostHiddenForActorTx(
        tx, org, actor.actorId, actor.actorRole, actor.permissions, actor.hideCostAndMargin
      );
      const [familyRows, memberRows] = await Promise.all([
        tx.select().from(productFamilies).where(eq(productFamilies.organizationId, org)).orderBy(asc(productFamilies.name)),
        tx.select().from(products)
          .where(and(eq(products.organizationId, org), isNotNull(products.familyId)))
          .orderBy(asc(products.code), asc(products.id)),
      ]);
      const memberIds = memberRows.map((m) => m.id);
      const stockRows = memberIds.length > 0
        ? await tx
            .select({
              productId: inventoryCostLayers.productId,
              qty: sql<string>`SUM(${inventoryCostLayers.qtyRemainingBase})`,
            })
            .from(inventoryCostLayers)
            .innerJoin(warehouses, eq(warehouses.id, inventoryCostLayers.warehouseId))
            .where(and(
              eq(inventoryCostLayers.organizationId, org),
              eq(warehouses.organizationId, org),
              inArray(inventoryCostLayers.productId, memberIds),
              gt(inventoryCostLayers.qtyRemainingBase, '0'),
              ne(warehouses.warehouseType, 'quarantine_claim'),
              warehouseId ? eq(inventoryCostLayers.warehouseId, warehouseId) : undefined
            ))
            .groupBy(inventoryCostLayers.productId)
        : [];
      const stockById = new Map(stockRows.map((r) => [r.productId, Number(r.qty)]));
      const membersByFamily = new Map<string, ProductFamilyMemberDto[]>();

      for (const m of memberRows) {
        if (!m.familyId || !m.optionValues) {
          continue;
        }

        const list = membersByFamily.get(m.familyId) ?? [];

        list.push({
          id: m.id, code: m.code, sku: m.sku, barcode: m.barcode, name: m.name, productType: m.productType,
          categoryId: m.categoryId, brandId: m.brandId,
          defaultBusinessUnitId: m.defaultBusinessUnitId, baseUomId: m.baseUomId,
          salePriceMinor: m.salePriceMinor.toString(), salePrice: minorToNumber(m.salePriceMinor),
          purchaseCostMinor: hideCost ? '0' : m.purchaseCostMinor.toString(),
          purchaseCost: hideCost ? 0 : minorToNumber(m.purchaseCostMinor),
          itemDiscountBps: m.itemDiscountBps, lowStockThreshold: m.lowStockThreshold, trackSerials: m.trackSerials,
          stockOnHand: stockById.get(m.id) ?? 0, status: m.status, optionValues: m.optionValues,
        });
        membersByFamily.set(m.familyId, list);
      }

      const families: ProductFamilyDto[] = familyRows.map((fam) => {
        const members = membersByFamily.get(fam.id) ?? [];
        const categoryIds = [...new Set(members.map((m) => m.categoryId).filter((c): c is string => Boolean(c)))];
        const baseUomId = members.find((m) => m.baseUomId)?.baseUomId ?? null;

        return {
          id: fam.id, name: fam.name, options: fam.options, updatedAt: fam.updatedAt.toISOString(),
          memberCount: members.length, activeMemberCount: members.filter((m) => m.status === 'active').length,
          baseUomId, categoryIds, members,
        };
      });

      return { families, canCreate, canManage };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' }
  );
}
