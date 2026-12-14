import { and, eq } from 'drizzle-orm';
import { accounts, customers, suppliers, type TezAccountTx } from '@tezaccount/db';
import { DomainError, NotFoundError } from '../../infra/errors.js';
import { resolveOrgBaseCurrencyTx } from '../fx/fx-context.helper.js';

export async function resolvePdcBankAccountTx(tx: TezAccountTx, organizationId: string, bankAccountCode: string) {
  const [[bankAcct], { baseCurrency }] = await Promise.all([
    tx.select().from(accounts)
      .where(and(eq(accounts.organizationId, organizationId), eq(accounts.code, bankAccountCode)))
      .limit(1),
    resolveOrgBaseCurrencyTx(tx, organizationId),
  ]);

  if (!bankAcct || !bankAcct.isBankOrCash || bankAcct.status !== 'active' || !bankAcct.allowPaymentReceipt) {
    throw new DomainError(`Invalid bank account ${bankAccountCode}`, 400, 'INVALID_BANK_NOMINAL');
  }

  if (bankAcct.currencyCode.toUpperCase() !== baseCurrency) {
    throw new DomainError(`Post-dated cheques require a ${baseCurrency} bank account`, 400, 'FOREIGN_BANK_PDC_UNSUPPORTED');
  }

  return bankAcct;
}

export async function assertPdcPartyExistsTx(
  tx: TezAccountTx,
  organizationId: string,
  partyType: 'customer' | 'supplier',
  partyId: string
) {
  if (partyType === 'customer') {
    const [cust] = await tx
      .select({ id: customers.id })
      .from(customers)
      .where(and(eq(customers.id, partyId), eq(customers.organizationId, organizationId)))
      .limit(1);

    if (!cust) {
      throw new NotFoundError('Customer not found');
    }

    return;
  }

  const [sup] = await tx
    .select({ id: suppliers.id })
    .from(suppliers)
    .where(and(eq(suppliers.id, partyId), eq(suppliers.organizationId, organizationId)))
    .limit(1);

  if (!sup) {
    throw new NotFoundError('Supplier not found');
  }
}
