import { and, eq } from 'drizzle-orm';
import { accounts, commissionPayouts, journalEntries, journalLines, withTenantTx, type TezAccountDb, type TezAccountTx } from '@tezaccount/db';
import { minorToNumber, type PayCommissionInput } from '@tezaccount/shared';
import { DomainError, NotFoundError, StateConflictError } from '../../infra/errors.js';
import { runIdempotentTx } from '../../infra/idempotency.js';
import { resolveTenantDefaultsTx } from '../../infra/tenant-context.js';
import { nextDocumentNumberTx } from '../ledger/document-sequence.js';
import { postJournalInTx } from '../ledger/journal-writer.js';
import { NOMINAL_CODES } from '../ledger/nominal-codes.js';

type Payment = PayCommissionInput & { organizationId: string; payoutId: string; actorId?: string; idempotencyKey?: string };

export async function paySalesCommission(db: TezAccountDb, input: Payment) {
  return withTenantTx(db, input.organizationId, async (tx) => {
    const { organizationId, actorId, idempotencyKey, ...payload } = input;
    const { result, replayed } = await runIdempotentTx(tx, {
      organizationId, scope: 'commission_payout', idempotencyKey, statusCode: 200, requestPayload: { actorId, ...payload },
      execute: () => settleCommission(tx, input),
    });

    return { ...result, replayed };
  });
}

async function settleCommission(tx: TezAccountTx, input: Payment) {
  const [payout] = await tx
    .select()
    .from(commissionPayouts)
    .where(and(eq(commissionPayouts.id, input.payoutId), eq(commissionPayouts.organizationId, input.organizationId)))
    .for('update');

  if (!payout) {
    throw new NotFoundError('Commission accrual not found');
  }

  if (payout.status !== 'accrued') {
    throw new StateConflictError('Commission payout is already paid', 'COMMISSION_ALREADY_PAID');
  }

  const [accrual] = payout.accrualJournalEntryId ? await tx.select({
    date: journalEntries.entryDate, businessUnitId: journalLines.businessUnitId,
  }).from(journalEntries)
    .innerJoin(journalLines, and(eq(journalLines.organizationId, input.organizationId), eq(journalLines.journalEntryId, journalEntries.id)))
    .innerJoin(accounts, and(eq(accounts.organizationId, input.organizationId), eq(accounts.id, journalLines.accountId)))
    .where(and(
      eq(journalEntries.organizationId, input.organizationId), eq(journalEntries.id, payout.accrualJournalEntryId),
      eq(accounts.code, NOMINAL_CODES.COMMISSIONS_PAYABLE), eq(journalLines.creditBaseMinor, payout.commissionMinor),
      eq(journalLines.partyType, 'employee'), eq(journalLines.partyId, payout.employeeId)
    )) : [];

  if (!accrual || input.paidDate < accrual.date || input.paidDate < payout.periodEnd) {
    throw new DomainError('Commission payment requires a prior or same-day accrual', 400, 'INVALID_PAYMENT_DATE');
  }

  const businessUnitId = accrual.businessUnitId ?? undefined;
  const bankCode = input.bankAccountCode ?? NOMINAL_CODES.CURRENT_BANK;
  const [defaults, [bank]] = await Promise.all([
    resolveTenantDefaultsTx(tx, input.organizationId),
    tx.select().from(accounts).where(and(eq(accounts.organizationId, input.organizationId), eq(accounts.code, bankCode))).limit(1),
  ]);

  if (!bank || !bank.isBankOrCash || bank.status !== 'active' || !bank.allowPaymentReceipt) {
    throw new DomainError(`Invalid bank/cash nominal ${bankCode}`, 400, 'INVALID_BANK_NOMINAL');
  }

  const voucherNo = await nextDocumentNumberTx(tx, input.organizationId, defaults.branchId, 'EP', input.paidDate);
  const settledIso = `${input.paidDate}T00:00:00.000Z`;
  const journal = await postJournalInTx(tx, {
    organizationId: input.organizationId,
    branchId: defaults.branchId,
    actorId: input.actorId,
    voucherType: 'EP',
    voucherNo,
    entryDate: input.paidDate,
    reference: payout.voucherNo,
    memo: input.notes ?? `Commission payout ${payout.voucherNo}`,
    sourceEntityType: 'commission_payout',
    sourceEntityId: payout.id,
    lines: [
      { accountCode: NOMINAL_CODES.COMMISSIONS_PAYABLE, description: `${voucherNo} settle commission`, debitBaseMinor: payout.commissionMinor, creditBaseMinor: 0n, businessUnitId, partyType: 'employee', partyId: payout.employeeId, cashSettledAt: settledIso },
      { accountCode: bank.code, description: `${voucherNo} bank/cash payout`, debitBaseMinor: 0n, creditBaseMinor: payout.commissionMinor, businessUnitId, partyType: 'employee', partyId: payout.employeeId, cashSettledAt: settledIso },
    ],
  });

  await tx
    .update(commissionPayouts)
    .set({ status: 'paid', paidDate: input.paidDate, bankAccountId: bank.id, payoutJournalEntryId: journal.id })
    .where(and(eq(commissionPayouts.organizationId, input.organizationId), eq(commissionPayouts.id, payout.id)));

  return { payout: { id: payout.id, voucherNo, status: 'paid', amount: minorToNumber(payout.commissionMinor) } };
}
