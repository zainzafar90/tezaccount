import { and, eq, gt } from 'drizzle-orm';
import { lcMachine, transition, type LcStatus } from '@tezaccount/accounting-core';
import { accounts, journalEntries, lettersOfCredit, withTenantTx, type TezAccountDb, type TezAccountTx } from '@tezaccount/db';
import type { CancelLcInput } from '@tezaccount/shared';
import { DomainError, NotFoundError } from '../../infra/errors.js';
import { runIdempotentTx } from '../../infra/idempotency.js';
import { resolveTenantDefaultsTx } from '../../infra/tenant-context.js';
import { nextDocumentNumberTx } from '../ledger/document-sequence.js';
import { postJournalInTx } from '../ledger/journal-writer.js';
import { assertDateNotLockedTx } from '../ledger/lock-date.helper.js';
import { NOMINAL_CODES } from '../ledger/nominal-codes.js';

export async function lockLcForEventTx(tx: TezAccountTx, organizationId: string, lcId: string, date: string) {
  const [lc] = await tx.select().from(lettersOfCredit)
    .where(and(eq(lettersOfCredit.id, lcId), eq(lettersOfCredit.organizationId, organizationId))).for('update');

  if (!lc) {
    throw new NotFoundError('Letter of Credit not found');
  }

  if (date < lc.openDate) {
    throw new DomainError('The event cannot precede the opening date of the Letter of Credit', 400, 'LC_EVENT_DATE');
  }

  const [later] = await tx.select({ id: journalEntries.id }).from(journalEntries).where(and(
    eq(journalEntries.organizationId, organizationId),
    eq(journalEntries.voucherType, 'LC'),
    eq(journalEntries.reference, lc.lcNumber),
    gt(journalEntries.entryDate, date)
  )).limit(1);

  if (later) {
    throw new DomainError('The event cannot precede a previous Letter of Credit posting', 400, 'LC_EVENT_DATE');
  }

  return lc;
}

export async function cancelLc(
  db: TezAccountDb,
  input: CancelLcInput & { organizationId: string; lcId: string; actorId?: string; idempotencyKey?: string }
) {
  return withTenantTx(db, input.organizationId, async (tx) => {
    const { organizationId, lcId, actorId, idempotencyKey, ...payload } = input;
    const { result, replayed } = await runIdempotentTx(tx, {
      organizationId, scope: 'POST:/api/manufacturing/lcs/cancel', idempotencyKey,
      requestPayload: { lcId, ...payload },
      statusCode: 200,
      execute: async () => {
        const lc = await lockLcForEventTx(tx, organizationId, lcId, payload.cancelDate);

        const nextState = transition(lcMachine, lc.status as LcStatus, 'CANCEL', {}).to;

        if (lc.marginDepositMinor > 0n) {
          const bankCode = payload.bankAccountCode ?? NOMINAL_CODES.CURRENT_BANK;
          const [defaults, [bank]] = await Promise.all([
            resolveTenantDefaultsTx(tx, organizationId),
            tx.select().from(accounts).where(and(eq(accounts.organizationId, organizationId), eq(accounts.code, bankCode))).limit(1),
          ]);

          if (!bank || !bank.isBankOrCash || bank.status !== 'active') {
            throw new DomainError(`Invalid bank account ${bankCode}`, 400, 'INVALID_BANK_NOMINAL');
          }

          const voucherNo = await nextDocumentNumberTx(tx, organizationId, defaults.branchId, 'LC', payload.cancelDate);

          await postJournalInTx(tx, {
            organizationId, branchId: defaults.branchId, actorId, voucherType: 'LC', voucherNo,
            entryDate: payload.cancelDate, reference: lc.lcNumber, memo: `LC Cancel ${lc.lcNumber}: ${payload.reason}`,
            lines: [
              { accountCode: bank.code, description: `${lc.lcNumber} margin refund`, debitBaseMinor: lc.marginDepositMinor, creditBaseMinor: 0n, businessUnitId: lc.businessUnitId ?? undefined, cashSettledAt: `${payload.cancelDate}T00:00:00.000Z` },
              { accountCode: NOMINAL_CODES.LC_MARGIN_DEPOSIT, description: `${lc.lcNumber} release margin`, debitBaseMinor: 0n, creditBaseMinor: lc.marginDepositMinor, businessUnitId: lc.businessUnitId ?? undefined, partyType: 'supplier', partyId: lc.supplierId },
            ],
          });
        } else {
          await assertDateNotLockedTx(tx, organizationId, actorId, payload.cancelDate);
        }

        await tx.update(lettersOfCredit).set({ status: nextState, notes: payload.reason }).where(eq(lettersOfCredit.id, lc.id));

        return { id: lc.id, lcNumber: lc.lcNumber, status: nextState };
      },
    });

    return { lc: result, replayed };
  });
}
