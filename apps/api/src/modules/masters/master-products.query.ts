import { and, asc, count, eq, gt, inArray, ne, or, sql, type SQL } from 'drizzle-orm';
import { categories, inventoryCostLayers, productBrands, productFamilies, products, warehouses, type TezAccountTx } from '@tezaccount/db';
import { listAmountRange } from '../../infra/list-range.helper.js';
import { buildAllowlistedOrder, type SortDirection } from '../../infra/list-sort.helper.js';
import { buildSearchTextTokenSql, type StockFilterQuery } from '../../infra/pagination.helper.js';
import { mergeFilterValues } from '../../infra/query-list.helper.js';
import { resolveCategorySubtreeIdsTx } from './category-tree.helper.js';
import { serializeProduct } from './masters-serializers.helper.js';

export interface MastersOverviewOptions {
  limit?: number;
  offset?: number;
  q?: string;
  stockFilter?: StockFilterQuery;
  stockFilters?: StockFilterQuery[];
  recordStatus?: 'active' | 'inactive' | 'all';
  minAmount?: string;
  maxAmount?: string;
  categoryId?: string;
  categoryIds?: string[];
  brandId?: string;
  brandIds?: string[];
  familyId?: string;
  familyIds?: string[];
  businessUnitId?: string;
  businessUnitIds?: string[];
  customerId?: string;
  supplierId?: string;
  slim?: boolean;
  entity?: 'customers' | 'suppliers' | 'products';
  sortBy?: string;
  sortDir?: SortDirection;
}

function stockBand(quantity: SQL, filters?: StockFilterQuery[]) {
  if (!filters || filters.length === 0) {
    return undefined;
  }

  const threshold = sql`COALESCE(${products.lowStockThreshold}, 0)`;
  const bands: Record<Exclude<StockFilterQuery, 'all'>, SQL> = {
    in_stock: sql`${quantity} > ${threshold}`,
    low_stock: sql`${quantity} > 0 AND ${quantity} <= ${threshold}`,
    out_of_stock: sql`${quantity} = 0`,
    oversold: sql`${quantity} < 0`,
  };
  const clauses = filters.filter((f): f is Exclude<StockFilterQuery, 'all'> => f !== 'all').map((f) => bands[f]);

  if (clauses.length === 0) {
    return undefined;
  }

  return and(eq(products.productType, 'stock'), clauses.length === 1 ? clauses[0] : or(...clauses));
}

function stockByProduct(tx: TezAccountTx, organizationId: string, ids?: string[]) {
  return tx.select({
    productId: inventoryCostLayers.productId,
    qty: sql<string>`SUM(${inventoryCostLayers.qtyRemainingBase})`.as('on_hand'),
  }).from(inventoryCostLayers)
    .innerJoin(warehouses, eq(warehouses.id, inventoryCostLayers.warehouseId))
    .where(and(
      eq(inventoryCostLayers.organizationId, organizationId),
      eq(warehouses.organizationId, organizationId),
      gt(inventoryCostLayers.qtyRemainingBase, '0'),
      ne(warehouses.warehouseType, 'quarantine_claim'),
      ids ? inArray(inventoryCostLayers.productId, ids) : undefined
    )).groupBy(inventoryCostLayers.productId);
}

export async function listMasterProductsTx(
  tx: TezAccountTx, organizationId: string, hideCost: boolean, opts: MastersOverviewOptions
) {
  const requestedCategories = mergeFilterValues(opts.categoryIds, opts.categoryId);
  const categoryIds = requestedCategories ? await resolveCategorySubtreeIdsTx(tx, organizationId, requestedCategories) : undefined;
  const brandIds = mergeFilterValues(opts.brandIds, opts.brandId);
  const familyIds = mergeFilterValues(opts.familyIds, opts.familyId);
  const businessUnitIds = mergeFilterValues(opts.businessUnitIds, opts.businessUnitId);
  const stockFilters = mergeFilterValues(opts.stockFilters, opts.stockFilter, 'all');
  const stock = stockByProduct(tx, organizationId).as('stock');
  const quantity = sql`COALESCE(${stock.qty}, 0)`;
  const stockFilter = stockBand(quantity, stockFilters);
  const joinStock = Boolean(stockFilter || opts.sortBy === 'stockOnHand');
  const where = and(
    eq(products.organizationId, organizationId),
    buildSearchTextTokenSql(opts.q ?? ''),
    opts.recordStatus && opts.recordStatus !== 'all' ? eq(products.status, opts.recordStatus) : undefined,
    brandIds ? inArray(products.brandId, brandIds) : undefined,
    familyIds ? inArray(products.familyId, familyIds) : undefined,
    categoryIds ? inArray(products.categoryId, categoryIds) : undefined,
    businessUnitIds ? inArray(products.defaultBusinessUnitId, businessUnitIds) : undefined,
    listAmountRange(products.salePriceMinor, opts.minAmount, opts.maxAmount),
    stockFilter
  );
  const order = buildAllowlistedOrder({
    map: {
      code: products.code, name: products.name, salePrice: products.salePriceMinor,
      sku: products.sku, barcode: products.barcode, status: products.status, createdAt: products.createdAt, updatedAt: products.updatedAt, stockOnHand: quantity,
      category: sql`(select ${categories.name} from ${categories} where ${categories.id} = ${products.categoryId}
        and ${categories.organizationId} = ${organizationId})`,
      ...(hideCost ? {} : { purchaseCost: products.purchaseCostMinor }),
    },
    sortBy: opts.sortBy, sortDir: opts.sortDir, fallback: [asc(products.name), asc(products.id)], tieBreaker: products.id,
  });
  const query = tx.select({
    product: products, brandName: productBrands.name, familyName: productFamilies.name,
    qty: joinStock ? quantity : sql`0`,
    total: sql<number>`COUNT(*) OVER ()::int`,
  }).from(products)
    .leftJoin(productBrands, and(eq(productBrands.organizationId, organizationId), eq(productBrands.id, products.brandId)))
    .leftJoin(productFamilies, and(eq(productFamilies.organizationId, organizationId), eq(productFamilies.id, products.familyId)));

  if (joinStock) {
    query.leftJoin(stock, eq(stock.productId, products.id));
  }

  const filtered = query.where(where).orderBy(...order);
  const rows = await (opts.limit ? filtered.limit(opts.limit).offset(opts.offset ?? 0) : filtered);
  let total = rows[0]?.total ?? 0;

  if (!rows.length && opts.offset) {
    const counter = tx.select({ total: count() }).from(products);

    if (stockFilter) {
      counter.leftJoin(stock, eq(stock.productId, products.id));
    }

    total = (await counter.where(where))[0]?.total ?? 0;
  }

  const ids = opts.limit ? rows.map((row) => row.product.id) : undefined;
  const quantities = !joinStock && rows.length ? await stockByProduct(tx, organizationId, ids) : [];
  const stockById = new Map(quantities.map((row) => [row.productId, Number(row.qty)]));

  return {
    total,
    rows: rows.map(({ product, qty, brandName, familyName }) => ({
      ...serializeProduct(product, stockById.get(product.id) ?? Number(qty), hideCost), brandName, familyName,
    })),
  };
}
