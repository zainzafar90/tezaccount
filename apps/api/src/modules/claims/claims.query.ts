import { and, count, desc, eq, ilike, notInArray, or } from 'drizzle-orm';
import { claimMachine } from '@tezaccount/accounting-core';
import { claims, customers, products, salesInvoices, withTenantTx, type TezAccountDb } from '@tezaccount/db';
import { escapeLikeToken } from '../../infra/pagination.helper.js';
import { resolveSupplierRmaStatus } from './supplier-rma-status.js';

interface ClaimsFilter {
  status?: 'all' | 'open' | 'settled' | 'rejected';
  q?: string;
  offset?: number;
  limit?: number;
}

export async function listClaims(db: TezAccountDb, organizationId: string, { status, q, limit = 25, offset = 0 }: ClaimsFilter) {
  const pattern = q ? `%${escapeLikeToken(q)}%` : undefined;
  const state = status && status !== 'all' ? status : undefined;
  const where = and(
    eq(claims.organizationId, organizationId),
    eq(claims.direction, 'customer_claim'),
    state === 'open' ? notInArray(claims.claimStatus, [...claimMachine.terminalStates]) : state && eq(claims.claimStatus, state),
    pattern ? or(
      ilike(claims.claimNumber, pattern), ilike(customers.businessName, pattern), ilike(products.name, pattern),
      ilike(salesInvoices.invoiceNumber, pattern), ilike(claims.serialNumber, pattern), ilike(claims.reason, pattern)
    ) : undefined
  );

  return withTenantTx(db, organizationId, async tx => {
    const source = tx.select({
      id: claims.id, claimNumber: claims.claimNumber, claimDate: claims.claimDate, createdAt: claims.createdAt,
      customerId: claims.customerId, customerName: customers.businessName, productName: products.name,
      sourceInvoiceNumber: salesInvoices.invoiceNumber, qty: claims.qtyBase, serialNumber: claims.serialNumber,
      resolution: claims.resolution, claimStatus: claims.claimStatus, approvedAmountMinor: claims.approvedAmountMinor,
      quarantineLotId: claims.quarantineLotId, supplierRmaOutcome: claims.supplierRmaOutcome,
    }).from(claims)
      .leftJoin(customers, eq(customers.id, claims.customerId))
      .leftJoin(salesInvoices, eq(salesInvoices.id, claims.sourceInvoiceId))
      .innerJoin(products, eq(products.id, claims.productId))
      .where(where).as('filtered_claims');

    const [aggregate] = await tx.select({ total: count() }).from(source);
    const rows = await tx.select().from(source)
      .orderBy(desc(source.claimDate), desc(source.createdAt), desc(source.id)).limit(limit).offset(offset);

    return {
      totalClaims: aggregate?.total ?? 0,
      claims: rows.map(row => ({
        id: row.id, claimNumber: row.claimNumber, claimDate: row.claimDate,
        customerId: row.customerId, customerName: row.customerName, productName: row.productName,
        sourceInvoiceNumber: row.sourceInvoiceNumber, qty: row.qty, serialNumber: row.serialNumber,
        claimStatus: row.claimStatus, resolution: row.resolution, approvedAmountMinor: row.approvedAmountMinor.toString(),
        supplierRmaStatus: resolveSupplierRmaStatus(row),
      })),
    };
  });
}
