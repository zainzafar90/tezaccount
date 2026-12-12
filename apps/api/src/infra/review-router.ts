import { Hono, type MiddlewareHandler } from 'hono';
import { withTenantTx, type TezAccountDb } from '@tezaccount/db';
import { createBankingRoutes } from '../modules/banking/banking.routes.js';
import { createBankReconciliationRoutes } from '../modules/banking/bank-reconciliation.routes.js';
import { createClaimsRoutes } from '../modules/claims/claims.routes.js';
import { createDashboardRoutes } from '../modules/dashboard/dashboard.routes.js';
import { createFixedAssetsRoutes } from '../modules/fixed-assets/fixed-assets.routes.js';
import { createFxRoutes } from '../modules/fx/fx.routes.js';
import { createGovernanceRoutes } from '../modules/governance/governance.routes.js';
import { createGovernanceExtRoutes } from '../modules/governance/governance-ext.routes.js';
import { createInventoryRoutes } from '../modules/inventory/inventory.routes.js';
import { createInventoryListRoutes } from '../modules/inventory/inventory-lists.routes.js';
import { createPriceListsRoutes } from '../modules/inventory/price-lists.routes.js';
import { createWarehouseRoutes } from '../modules/inventory/warehouses.routes.js';
import { createKhataRoutes } from '../modules/khata/khata.routes.js';
import { createAccountingRoutes } from '../modules/ledger/accounting.routes.js';
import { createManufacturingRoutes } from '../modules/manufacturing/manufacturing.routes.js';
import { createEntityCrudRoutes } from '../modules/masters/entity-crud.routes.js';
import { createMastersRoutes } from '../modules/masters/masters.routes.js';
import { createPdfRoutes } from '../modules/pdf/pdf.routes.js';
import { getOrganizationProfile } from '../modules/platform/organization-profile.service.js';
import { createSmartSettingsRoutes } from '../modules/platform/smart-settings.routes.js';
import { createProjectsBudgetsRoutes } from '../modules/projects-budgets/projects-budgets.routes.js';
import { createPurchasesRoutes } from '../modules/purchases/purchases.routes.js';
import { createTradeRegisterRoutes } from '../modules/registers/trade-register.routes.js';
import { createReportsRoutes } from '../modules/reports/reports.routes.js';
import { createQuotationRoutes } from '../modules/sales/quotation.routes.js';
import { createSalesActivityRoutes } from '../modules/sales/sales-activity.routes.js';
import { createSalesReturnsRoutes } from '../modules/sales/sales-returns.routes.js';
import { createSalesRoutes } from '../modules/sales/sales.routes.js';
import { createShellSummaryRoutes } from '../modules/shell/shell-summary.routes.js';
import { createTaxRoutes } from '../modules/tax/tax.routes.js';
import { createTranchesRoutes } from '../modules/tranches/tranches.routes.js';
import { createWorkforceRoutes } from '../modules/workforce/workforce.routes.js';
import { handleApiError } from './errors.js';
import { MigrationHoldError } from './migration-hold.js';
import { assertOrgBranchTx, currentRequestBranchId } from './request-branch.js';
import { getVerifiedReviewDb, type ReviewDatabaseProvider } from './review-database.js';
import type { ApiEnv } from './tenant-context.js';

type ReviewEnv = ApiEnv & { Bindings: Readonly<ApiEnv['Variables']> };

function createReviewRouter(db: TezAccountDb) {
  const app = new Hono<ReviewEnv>();

  app.onError(handleApiError);
  app.use('*', async (c, next) => {
    for (const key of [
      'organizationId', 'actorId', 'actorRole', 'canOverrideWarranty', 'isOrgAdmin', 'permissions',
      'permissionAuthorized', 'hideCostAndMargin', 'requestId', 'reviewAsOf',
    ] as const) {
      c.set(key, c.env[key]);
    }

    await next();
  });

  app.get('/api/settings/organization', async c => {
    const id = c.get('organizationId');

    return c.json(await withTenantTx(db, id, tx => getOrganizationProfile(tx, id)));
  });
  app.route('/', createSmartSettingsRoutes(db, db));
  app.route('/', createShellSummaryRoutes(db));
  app.route('/', createDashboardRoutes(db));
  app.route('/', createReportsRoutes(db));
  app.route('/', createMastersRoutes(db));
  app.route('/', createEntityCrudRoutes(db));
  app.route('/', createPurchasesRoutes(db));
  app.route('/', createSalesRoutes(db));
  app.route('/', createTradeRegisterRoutes(db));
  app.route('/', createSalesReturnsRoutes(db));
  app.route('/', createSalesActivityRoutes(db));
  app.route('/', createQuotationRoutes(db));
  app.route('/', createInventoryRoutes(db));
  app.route('/', createInventoryListRoutes(db));
  app.route('/', createWarehouseRoutes(db));
  app.route('/', createPriceListsRoutes(db));
  app.route('/', createTranchesRoutes(db));
  app.route('/', createClaimsRoutes(db));
  app.route('/', createAccountingRoutes(db));
  app.route('/', createKhataRoutes(db, db));
  app.route('/', createPdfRoutes(db));
  app.route('/', createBankingRoutes(db));
  app.route('/', createBankReconciliationRoutes(db));
  app.route('/', createTaxRoutes(db));
  app.route('/', createFxRoutes(db));
  app.route('/', createGovernanceRoutes(db));
  app.route('/', createGovernanceExtRoutes(db, db));
  app.route('/', createManufacturingRoutes(db));
  app.route('/', createFixedAssetsRoutes(db));
  app.route('/', createProjectsBudgetsRoutes(db));
  app.route('/', createWorkforceRoutes(db));

  return app;
}

export function routeOrganizationReview(getReviewDb?: ReviewDatabaseProvider): MiddlewareHandler<ApiEnv> {
  const routers = new WeakMap<TezAccountDb, ReturnType<typeof createReviewRouter>>();

  return async (c, next) => {
    const { reviewAsOf, organizationId, actorId } = c.var;

    if (!reviewAsOf) {
      await next();

      return;
    }

    const { method, path } = c.req;
    const report = method === 'POST' && (path === '/api/reports/run' || path === '/api/reports/export');

    if (!report && method !== 'GET' && method !== 'HEAD') {
      throw new MigrationHoldError();
    }

    const db = await getVerifiedReviewDb(getReviewDb, organizationId, actorId, reviewAsOf);
    const branchId = currentRequestBranchId();

    if (branchId) {
      await withTenantTx(db, organizationId, tx => assertOrgBranchTx(tx, organizationId, branchId, { activeOnly: true }));
    }

    const router = routers.get(db) ?? createReviewRouter(db);

    routers.set(db, router);

    return router.fetch(c.req.raw, c.var);
  };
}
