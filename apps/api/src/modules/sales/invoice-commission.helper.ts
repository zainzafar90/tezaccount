import { and, eq, inArray } from 'drizzle-orm';
import { computeSalesCommission, quoteLineCommission } from '@tezaccount/accounting-core';
import { employees, organizations, productBrands, products, type TezAccountTx } from '@tezaccount/db';
import { NotFoundError } from '../../infra/errors.js';
import type { PreparedInvoiceTotals } from './invoice-line-builder.js';

type LineSnapshot = {
  soldBrandId?: string;
  soldBrandName?: string;
} & Partial<ReturnType<typeof quoteLineCommission>>;

export async function resolveInvoiceCommissionTx(
  tx: TezAccountTx,
  params: { organizationId: string; salespersonId?: string; prepared: PreparedInvoiceTotals }
) {
  const { organizationId, salespersonId, prepared } = params;
  const lines = new Map<number, LineSnapshot>();
  const base = { header: { salespersonId: salespersonId ?? null, commissionMinor: 0n }, lines };
  const brandRows = await tx.select({
    productId: products.id, id: productBrands.id, name: productBrands.name, rate: productBrands.commissionRateBps,
  }).from(products).innerJoin(productBrands, and(
    eq(productBrands.organizationId, organizationId), eq(productBrands.id, products.brandId), eq(productBrands.status, 'active')
  )).where(and(eq(products.organizationId, organizationId), inArray(products.id, prepared.preparedLines.map(line => line.productId))));
  const brands = new Map(brandRows.map(row => [row.productId, row]));

  if (!salespersonId) {
    for (const line of prepared.preparedLines) {
      const brand = brands.get(line.productId);

      if (brand) {
        lines.set(line.lineNo, { soldBrandId: brand.id, soldBrandName: brand.name });
      }
    }

    return base;
  }

  const [emp] = await tx.select({
    eligible: employees.commissionEligible, rate: employees.commissionRateBps, taxBasis: organizations.commissionTaxBasis,
  }).from(employees).innerJoin(organizations, eq(organizations.id, employees.organizationId))
    .where(and(eq(employees.id, salespersonId), eq(employees.organizationId, organizationId)));

  if (!emp) {
    throw new NotFoundError('Salesperson not found');
  }

  const taxBasis = emp.taxBasis === 'inc_tax' ? 'inc_tax' : 'ex_tax';

  const header = { salespersonId, salespersonRateBps: emp.eligible ? emp.rate : 0, commissionTaxBasis: taxBasis };

  if (!brands.size) {
    const calc = computeSalesCommission({
      subtotalMinor: prepared.subtotalMinor, discountMinor: prepared.discountMinor, taxMinor: prepared.taxMinor,
      taxBasis, commissionRateBps: emp.eligible ? emp.rate : 0,
    });

    return { header: { ...header, commissionMinor: calc.commissionMinor }, lines };
  }

  let commissionMinor = 0n;

  for (const line of prepared.preparedLines) {
    const brand = brands.get(line.productId);
    const calc = quoteLineCommission({
      eligible: emp.eligible, employeeRateBps: emp.rate, brandRateBps: brand?.rate,
      lineTotalMinor: line.lineTotalMinor, taxMinor: line.taxMinor, taxBasis,
    });

    commissionMinor += calc.commissionMinor;
    lines.set(line.lineNo, { soldBrandId: brand?.id, soldBrandName: brand?.name, ...calc });
  }

  return { header: { ...header, commissionMinor }, lines };
}
