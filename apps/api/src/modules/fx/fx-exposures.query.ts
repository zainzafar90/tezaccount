import { and, eq, inArray, lte, ne, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  accounts as a, customers, journalEntries as e, journalLines as l, suppliers, withTenantTx, type TezAccountDb, type TezAccountTx,
} from '@tezaccount/db';
import { CURRENCY_BY_CODE, minorToNumber, type FxPartyType } from '@tezaccount/shared';
import { todayIsoDate } from '../../infra/tenant-context.js';
import { NOMINAL_CODES } from '../ledger/nominal-codes.js';
import { resolveOrgBaseCurrencyTx } from './fx-context.helper.js';
import { fxModesTx } from './fx-party-policy.js';

export interface FxExposureItem {
  kind: 'bank_account' | 'ap_control' | 'ar_control' | 'lc_liability';
  accountId: string;
  accountCode: string;
  accountName: string;
  partyId: string | null;
  partyName: string | null;
  currencyCode: string;
  foreignDigits: number;
  foreignBalanceMinor: bigint;
  historicalBaseMinor: bigint;
}

interface PartyScope {
  partyType: FxPartyType;
  partyIds?: string[];
}

function exposureKind(code: string): FxExposureItem['kind'] {
  switch (code) {
    case NOMINAL_CODES.DEBTORS:
      return 'ar_control';
    case NOMINAL_CODES.TRADE_CREDITORS:
      return 'ap_control';
    case NOMINAL_CODES.LC_LIABILITY:
      return 'lc_liability';
    default:
      return 'bank_account';
  }
}

export async function collectFxExposuresTx(
  tx: TezAccountTx,
  organizationId: string,
  asOfDate: string,
  canViewBanks: boolean,
  scope?: PartyScope
): Promise<{ baseCurrency: string; baseDigits: number; exposures: FxExposureItem[] }> {
  const { baseCurrency, baseDigits } = await resolveOrgBaseCurrencyTx(tx, organizationId);
  const source = alias(e, 'fx_source');
  const control = scope?.partyType === 'customer' ? NOMINAL_CODES.DEBTORS : NOMINAL_CODES.TRADE_CREDITORS;
  const other = scope ? undefined : or(
    eq(a.code, NOMINAL_CODES.LC_LIABILITY),
    canViewBanks ? and(eq(a.isBankOrCash, true), eq(a.currencyCode, l.currencyCode)) : undefined
  );
  const party = scope?.partyType === 'customer' ? customers : suppliers;
  const partyId = sql<string | null>`case when ${a.isBankOrCash} then null else ${l.partyId} end`;
  const name = sql<string | null>`case when ${a.isBankOrCash} then null else ${party.businessName} end`;
  const rows = await tx.select({
    accountId: a.id, accountCode: a.code, accountName: a.name, currencyCode: l.currencyCode,
    partyId, partyName: name,
    foreignBalanceMinor: sql`sum(${l.debitTxnMinor} - ${l.creditTxnMinor})`.mapWith(BigInt),
    historicalBaseMinor: sql`sum(${l.debitBaseMinor} - ${l.creditBaseMinor})`.mapWith(BigInt),
  }).from(l)
    .innerJoin(a, and(eq(a.id, l.accountId), eq(a.organizationId, organizationId)))
    .innerJoin(e, and(eq(e.id, l.journalEntryId), eq(e.organizationId, organizationId)))
    .leftJoin(source, and(eq(source.id, e.reversalOfEntryId), eq(source.organizationId, organizationId)))
    .leftJoin(party, and(eq(party.id, l.partyId), eq(party.organizationId, organizationId)))
    .where(and(
      eq(l.organizationId, organizationId), inArray(e.status, ['posted', 'reversed']),
      lte(e.entryDate, asOfDate), ne(l.currencyCode, baseCurrency),
      or(eq(a.code, control), other),
      scope && eq(l.partyType, scope.partyType),
      scope && sql`${party.id} is not null`,
      scope?.partyIds && inArray(l.partyId, scope.partyIds),
      /* Exclude unapplied Supplier advances and their reversals. */
      sql`not (${a.code} = ${NOMINAL_CODES.TRADE_CREDITORS}
        and ${l.businessUnitId} is null and ${l.partyType} is not distinct from 'supplier'
        and (${e.voucherType} in ('VP','VPW') or coalesce(${source.voucherType}, '') in ('VP','VPW')))`
    ))
    .groupBy(a.id, l.currencyCode, partyId, name)
    .orderBy(a.id, partyId, l.currencyCode);
  const exposures: FxExposureItem[] = [];

  for (const row of rows) {
    const kind = exposureKind(row.accountCode);

    if (row.foreignBalanceMinor === 0n || (kind === 'ar_control' && row.foreignBalanceMinor < 0n)
      || ((kind === 'ap_control' || kind === 'lc_liability') && row.foreignBalanceMinor > 0n)) {
      continue;
    }

    exposures.push({ ...row, kind, foreignDigits: CURRENCY_BY_CODE.get(row.currencyCode)?.minorDigits ?? 2 });
  }

  return { baseCurrency, baseDigits, exposures };
}

export async function listFxExposures(
  db: TezAccountDb,
  params: { organizationId: string; asOfDate?: string; canViewBanks?: boolean }
) {
  const cutoff = params.asOfDate ?? todayIsoDate();

  return withTenantTx(
    db,
    params.organizationId,
    async (tx) => {
      const { baseCurrency, baseDigits, exposures } = await collectFxExposuresTx(tx, params.organizationId, cutoff, params.canViewBanks !== false);

      return {
        asOfDate: cutoff,
        modes: await fxModesTx(tx, params.organizationId),
        baseCurrency,
        exposures: exposures.map((e) => ({
          kind: e.kind,
          accountCode: e.accountCode,
          accountName: e.accountName,
          partyId: e.partyId,
          partyName: e.partyName,
          currencyCode: e.currencyCode,
          foreignBalance: minorToNumber(e.foreignBalanceMinor, e.foreignDigits),
          historicalBase: minorToNumber(e.historicalBaseMinor, baseDigits),
        })),
      };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' }
  );
}
