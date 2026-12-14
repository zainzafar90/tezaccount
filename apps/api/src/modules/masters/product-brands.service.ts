import { and, asc, eq, inArray } from 'drizzle-orm';
import { auditLogs, productBrands, products, withTenantTx, type TezAccountDb, type TezAccountTx } from '@tezaccount/db';
import type { AssignProductBrandInput, SaveProductBrandInput } from '@tezaccount/shared';
import { ForbiddenError, NotFoundError, StateConflictError } from '../../infra/errors.js';
import { runIdempotentTx } from '../../infra/idempotency.js';
import { hasActorPermission } from '../../infra/tenant-context.js';
import { buildStrictXlsxBuffer } from '../reports/ooxml-xlsx.js';
import { canReadProducts, type MastersActorContext } from './masters-access.helper.js';

interface BrandActor {
  organizationId: string;
  actorId?: string;
  idempotencyKey?: string;
}

function canMaintain(actor: MastersActorContext, resource: string) {
  if (actor.permissions !== undefined || actor.isOrgAdmin) {
    return hasActorPermission(actor, resource, 'modify');
  }

  return actor.actorRole === 'owner' || actor.actorRole === 'manager';
}

export function listProductBrands(db: TezAccountDb, org: string, actor: MastersActorContext) {
  if (!canReadProducts(actor) && !canMaintain(actor, 'products')) {
    throw new ForbiddenError('Product access required');
  }

  const canAssign = canMaintain(actor, 'products');
  const canManage = canAssign && canMaintain(actor, 'commissions');

  return withTenantTx(db, org, async (tx) => {
    const rows = await tx.select({
      id: productBrands.id, name: productBrands.name, status: productBrands.status, version: productBrands.version,
      updatedAt: productBrands.updatedAt,
      ...(canManage ? { commissionRateBps: productBrands.commissionRateBps } : {}),
    }).from(productBrands).where(eq(productBrands.organizationId, org)).orderBy(asc(productBrands.name));
    const brands = rows.map(row => ({ ...row, updatedAt: row.updatedAt.toISOString() }));

    return { brands, canManage, canAssign };
  });
}

export async function exportBrandAssignments(db: TezAccountDb, org: string, actor: MastersActorContext) {
  if (!canMaintain(actor, 'products')) {
    throw new ForbiddenError('Product modification permission required');
  }

  const rows = await withTenantTx(db, org, tx => tx.select({
    code: products.code, product: products.name, brand: productBrands.name,
  }).from(products).leftJoin(productBrands, and(eq(productBrands.organizationId, org), eq(productBrands.id, products.brandId)))
    .where(eq(products.organizationId, org)).orderBy(products.code));

  return buildStrictXlsxBuffer({
    title: 'Product Brands', sheetName: 'Products', rows,
    columns: [{ key: 'code', label: 'Product Code' }, { key: 'product', label: 'Product' }, { key: 'brand', label: 'Brand' }],
  });
}

export async function assertActiveBrand(tx: TezAccountTx, org: string, id?: string | null) {
  if (!id) {
    return;
  }

  const [row] = await tx.select({ id: productBrands.id }).from(productBrands).where(and(
    eq(productBrands.organizationId, org), eq(productBrands.id, id), eq(productBrands.status, 'active')
  )).for('share');

  if (!row) {
    throw new NotFoundError('Active Brand not found');
  }
}

export function saveProductBrand(db: TezAccountDb, actor: BrandActor & MastersActorContext, data: SaveProductBrandInput) {
  if (!canMaintain(actor, 'products') || !canMaintain(actor, 'commissions')) {
    throw new ForbiddenError('Product and commission access required');
  }

  const { organizationId, actorId, idempotencyKey } = actor;

  return withTenantTx(db, organizationId, (tx) => runIdempotentTx(tx, {
    organizationId, scope: 'POST:/api/masters/brands', idempotencyKey, requestPayload: data,
    execute: async () => {
      const values = { name: data.name, commissionRateBps: data.commissionRateBps };
      const [brand] = data.action === 'create'
        ? await tx.insert(productBrands).values({ organizationId, ...values }).returning()
        : await tx.update(productBrands).set({ ...values, version: data.version + 1, status: data.status })
          .where(and(eq(productBrands.organizationId, organizationId), eq(productBrands.id, data.id),
            eq(productBrands.version, data.version))).returning();

      if (!brand) {
        throw new StateConflictError('Brand unavailable or changed. Reload and try again.');
      }

      await tx.insert(auditLogs).values({
        organizationId, actorId, eventType: data.action, entityType: 'product_brand', entityId: brand.id,
        diffJson: { ...values, version: brand.version, status: brand.status },
      });

      return { id: brand.id, version: brand.version, status: brand.status, updatedAt: brand.updatedAt.toISOString() };
    },
  }));
}

export function assignProductBrand(db: TezAccountDb, actor: BrandActor & MastersActorContext, data: AssignProductBrandInput) {
  if (!canMaintain(actor, 'products')) {
    throw new ForbiddenError('Product modification permission required');
  }

  const { organizationId, actorId, idempotencyKey } = actor;

  return withTenantTx(db, organizationId, (tx) => runIdempotentTx(tx, {
    organizationId, scope: 'POST:/api/masters/brands/assign', idempotencyKey, requestPayload: data,
    execute: async () => {
      await assertActiveBrand(tx, organizationId, data.brandId);

      const scope = and(eq(products.organizationId, organizationId), inArray(products.code, data.codes));
      const matches = await tx.select({ id: products.id, brandId: products.brandId }).from(products)
        .where(scope).orderBy(products.id).for('update');

      if (matches.length !== data.codes.length) {
        throw new NotFoundError('One or more Product codes were not found. No changes saved.');
      }

      await tx.update(products).set({ brandId: data.brandId })
        .where(and(eq(products.organizationId, organizationId), inArray(products.id, matches.map(row => row.id))));
      await tx.insert(auditLogs).values({
        organizationId, actorId, eventType: 'update', entityType: 'product_brand_assignment', entityId: data.brandId,
        diffJson: { before: matches, brandId: data.brandId },
      });

      return { count: matches.length };
    },
  }));
}
