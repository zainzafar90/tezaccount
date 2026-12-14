import { and, asc, eq, inArray, lte, or } from 'drizzle-orm';
import type { JournalLineInput } from '@tezaccount/accounting-core';
import { accounts, auditLogs, fxRevaluations, journalEntries, journalLines, type TezAccountTx } from '@tezaccount/db';
import { minorToNumber, type FxPartyPreview, type RunMonthEndRevaluationInput } from '@tezaccount/shared';
import { nextDocumentNumberTx } from '../ledger/document-sequence.js';
import { postJournalInTx } from '../ledger/journal-writer.js';
import { NOMINAL_CODES } from '../ledger/nominal-codes.js';
import type { FxExposureItem } from './fx-exposures.query.js';

export interface FxEntry {
  exp: FxExposureItem;
  closingRateStr: string;
  gainLossMinor: bigint;
  revaluedBaseMinor: bigint;
}

export interface FxPlan {
  branchId: string;
  baseCurrency: string;
  baseDigits: number;
  entries: FxEntry[];
  preview: FxPartyPreview;
}

export async function lockFxAccountsTx(tx: TezAccountTx, organizationId: string) {
  await tx
    .select({ id: accounts.id })
    .from(accounts)
    .where(
      and(
        eq(accounts.organizationId, organizationId),
        or(
          eq(accounts.isBankOrCash, true),
          inArray(accounts.code, [
            NOMINAL_CODES.TRADE_CREDITORS,
            NOMINAL_CODES.DEBTORS,
            NOMINAL_CODES.LC_LIABILITY,
            NOMINAL_CODES.FX_UNREALIZED_GAIN,
            NOMINAL_CODES.FX_UNREALIZED_LOSS,
          ])
        )
      )
    )
    .orderBy(asc(accounts.id))
    .for('update');
}

export async function postFxPlanTx(
  tx: TezAccountTx,
  organizationId: string,
  actorId: string | undefined,
  payload: RunMonthEndRevaluationInput,
  { entries, branchId, baseCurrency, baseDigits }: FxPlan
) {
  const posted: Array<{ voucherNo: string; reversalVoucherNo: string; kind: string; currencyCode: string; label: string; gainLoss: number }> = [];

  for (const { exp, closingRateStr, gainLossMinor } of entries) {
    if (gainLossMinor === 0n) {
      continue;
    }

    const isGain = gainLossMinor > 0n;
    const absDelta = isGain ? gainLossMinor : -gainLossMinor;
    const label = exp.partyName ? `${exp.accountName} (${exp.partyName})` : exp.accountName;
    const voucherNo = await nextDocumentNumberTx(tx, organizationId, branchId, 'FXR', payload.revaluationDate);
    const reversalVoucherNo = await nextDocumentNumberTx(tx, organizationId, branchId, 'FXR', payload.reversalDate);
    const partyType = exp.kind === 'ar_control' ? 'customer' : 'supplier';
    const monetaryMeta = {
      accountCode: exp.accountCode,
      currencyCode: exp.currencyCode,
      exchangeRate: closingRateStr,
      debitTxnMinor: 0n,
      creditTxnMinor: 0n,
      partyType: exp.partyId ? partyType : undefined,
      partyId: exp.partyId ?? undefined,
    } as const;
    const lines: JournalLineInput[] = isGain
      ? [
          { ...monetaryMeta, description: `${voucherNo} unrealized FX gain (${label})`, debitBaseMinor: absDelta, creditBaseMinor: 0n },
          { accountCode: NOMINAL_CODES.FX_UNREALIZED_GAIN, description: `${voucherNo} FX unrealized gain ${exp.currencyCode}`, currencyCode: baseCurrency, debitBaseMinor: 0n, creditBaseMinor: absDelta },
        ]
      : [
          { accountCode: NOMINAL_CODES.FX_UNREALIZED_LOSS, description: `${voucherNo} FX unrealized loss ${exp.currencyCode}`, currencyCode: baseCurrency, debitBaseMinor: absDelta, creditBaseMinor: 0n },
          { ...monetaryMeta, description: `${voucherNo} unrealized FX loss (${label})`, debitBaseMinor: 0n, creditBaseMinor: absDelta },
        ];
    const journal = await postJournalInTx(tx, {
      organizationId, branchId, actorId, voucherType: 'FXR', voucherNo,
      entryDate: payload.revaluationDate, reference: `${exp.currencyCode}@${closingRateStr}`,
      memo: payload.notes ?? `Month-End FX Revaluation ${exp.currencyCode} (${label})`,
      sourceEntityType: 'fx_month_end_revaluation', lines,
    });
    const revLines: JournalLineInput[] = lines.map((l) => ({
      ...l,
      description: `Auto-reverse ${l.description ?? voucherNo}`,
      debitBaseMinor: l.creditBaseMinor,
      creditBaseMinor: l.debitBaseMinor,
      debitTxnMinor: l.creditTxnMinor ?? l.creditBaseMinor,
      creditTxnMinor: l.debitTxnMinor ?? l.debitBaseMinor,
    }));
    const revJournal = await postJournalInTx(tx, {
      organizationId, branchId, actorId, voucherType: 'FXR', voucherNo: reversalVoucherNo,
      entryDate: payload.reversalDate, reference: `REV-AUTO:${voucherNo}`,
      memo: `Auto-reversal of ${voucherNo} (${exp.currencyCode})`,
      sourceEntityType: 'fx_month_end_revaluation', lines: revLines,
    });

    await tx.insert(fxRevaluations).values({
      organizationId, voucherNo, revaluationDate: payload.revaluationDate, revaluationKind: exp.kind,
      accountId: exp.accountId, partyId: exp.partyId, currencyCode: exp.currencyCode,
      foreignBalanceMinor: exp.foreignBalanceMinor, closingRate: closingRateStr, gainLossMinor,
      journalEntryId: journal.id, reversalDate: payload.reversalDate, reversalJournalEntryId: revJournal.id,
      notes: payload.notes ?? null, createdBy: actorId,
    });
    posted.push({ voucherNo, reversalVoucherNo, kind: exp.kind, currencyCode: exp.currencyCode, label, gainLoss: minorToNumber(gainLossMinor, baseDigits) });
  }

  await tx.insert(auditLogs).values({
    organizationId, actorId, eventType: 'post', entityType: 'fx_month_end_revaluation',
    diffJson: { revaluationDate: payload.revaluationDate, reversalDate: payload.reversalDate, count: posted.length },
  });

  return { revaluationDate: payload.revaluationDate, reversalDate: payload.reversalDate, count: posted.length, entries: posted };
}

export async function queryHistoricalBaseMinorTx(
  tx: TezAccountTx,
  params: { accountId: string; businessUnitId?: string; asOfDate: string }
): Promise<bigint> {
  const lineFilters = [eq(journalLines.accountId, params.accountId)];

  if (params.businessUnitId) {
    lineFilters.push(eq(journalLines.businessUnitId, params.businessUnitId));
  }

  const [entryRows, lineRows] = await Promise.all([
    tx
      .select({ id: journalEntries.id })
      .from(journalEntries)
      .where(and(inArray(journalEntries.status, ['posted', 'reversed']), lte(journalEntries.entryDate, params.asOfDate))),
    tx.select().from(journalLines).where(and(...lineFilters)),
  ]);
  const activeIds = new Set(entryRows.map((e) => e.id));

  return lineRows
    .filter((l) => activeIds.has(l.journalEntryId))
    .reduce((sum, l) => sum + l.debitBaseMinor - l.creditBaseMinor, 0n);
}
