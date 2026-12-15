import { asc, eq } from 'drizzle-orm';
import { branches, warehouses, type TezAccountTx } from '@tezaccount/db';
import { DomainError, NotFoundError } from './errors.js';
import { currentRequestBranchId } from './request-branch.js';

export interface TenantDefaults {
  branchId: string;
  mainWarehouseId: string;
  quarantineWarehouseId: string;
}

export async function resolveTenantDefaultsTx(
  tx: TezAccountTx,
  organizationId: string,
  requestBranchId = currentRequestBranchId()
): Promise<TenantDefaults> {
  const branchRows = await tx
    .select()
    .from(branches)
    .where(eq(branches.organizationId, organizationId))
    .orderBy(asc(branches.createdAt), asc(branches.id));
  const whRows = await tx
    .select()
    .from(warehouses)
    .where(eq(warehouses.organizationId, organizationId))
    .orderBy(asc(warehouses.createdAt), asc(warehouses.id));

  const requestBranch = requestBranchId ? branchRows.find((row) => row.id === requestBranchId) : undefined;

  if (requestBranchId && !requestBranch) {
    throw new NotFoundError('Branch not found');
  }

  const branch = requestBranch ?? branchRows.find((row) => row.isDefault) ?? branchRows[0];
  const activeWhs = whRows.filter((row) => row.status === 'active');
  const orgMainWh =
    activeWhs.find((row) => row.isDefault && row.warehouseType === 'standard')
    ?? whRows.find((row) => row.isDefault)
    ?? activeWhs.find((row) => row.warehouseType === 'standard')
    ?? whRows.find((row) => row.warehouseType === 'standard');
  const branchWhs = requestBranch ? activeWhs.filter((row) => row.branchId === requestBranch.id) : [];
  const preferredId = requestBranch?.posDefaultsJson?.defaultWarehouseId;
  const ownStandard =
    branchWhs.find((row) => row.id === preferredId && row.warehouseType === 'standard')
    ?? branchWhs.find((row) => row.isDefault && row.warehouseType === 'standard')
    ?? branchWhs.find((row) => row.warehouseType === 'standard');
  const ownClaim = branchWhs.find((row) => row.warehouseType === 'quarantine_claim');
  const isolated = Boolean(requestBranch && !requestBranch.isDefault);

  if (isolated && (!ownStandard || !ownClaim)) {
    throw new DomainError('This branch has no stock location set up', 400, 'BRANCH_STOCK_MISSING');
  }

  const mainWh = ownStandard ?? orgMainWh;
  const quarantineWh =
    ownClaim
    ?? activeWhs.find((row) => row.warehouseType === 'quarantine_claim')
    ?? whRows.find((row) => row.warehouseType === 'quarantine_claim')
    ?? mainWh;

  if (!branch || !mainWh || !quarantineWh) {
    throw new DomainError(`Tenant ${organizationId} is missing default branch or warehouses`, 400, 'TENANT_INCOMPLETE');
  }

  return {
    branchId: branch.id,
    mainWarehouseId: mainWh.id,
    quarantineWarehouseId: quarantineWh.id,
  };
}

export function todayIsoDate(timeZone = 'Asia/Karachi'): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export function currentFiscalYear(dateIso = todayIsoDate()): string {
  const year = Number(dateIso.slice(0, 4));
  const month = Number(dateIso.slice(5, 7));

  /* Pakistan fiscal year: July 1 to June 30 */
  const startYear = month >= 7 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, '0');

  return `FY${startYear}-${endShort}`;
}
