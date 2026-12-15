import { and, eq, inArray, sql } from 'drizzle-orm';
import {
  accounts, journalEntries, journalLines, type businessUnits, type interUnitClearingEntries,
  type organizations, type TezAccountTx,
} from '@tezaccount/db';
import { minorToNumber } from '@tezaccount/shared';
import { canActorViewPublicKhata, type ActorRole } from '../../infra/tenant-context.js';
import { isCostDerivedClearing } from '../ledger/cost-mask.helper.js';
import { isCostHiddenForActorTx } from '../pdf/pdf-access.helper.js';

export interface KhataActor {
  actorId?: string;
  actorRole: ActorRole;
  isOrgAdmin?: boolean;
  hideCostAndMargin?: boolean;
  permissions?: Record<string, string[]>;
}

type ClearingRow = typeof interUnitClearingEntries.$inferSelect;
type UnitRow = typeof businessUnits.$inferSelect;
type UnitPl = { rev: bigint; cogs: bigint };

export async function resolveKhataVisibilityTx(tx: TezAccountTx, organizationId: string, actor?: KhataActor) {
  const hideCost = actor
    ? await isCostHiddenForActorTx(tx, organizationId, actor.actorId, actor.actorRole, actor.permissions, actor.hideCostAndMargin)
    : false;

  return { hideCost, hideTokens: !canActorViewPublicKhata(actor) };
}

export async function queryKhataUnitPlByUnitTx(tx: TezAccountTx, organizationId: string): Promise<Map<string, UnitPl>> {
  const rows = await tx
    .select({
      businessUnitId: journalLines.businessUnitId,
      revenueMinor: sql<string>`COALESCE(SUM(CASE WHEN ${accounts.code} LIKE '41%' THEN ${journalLines.creditBaseMinor} - ${journalLines.debitBaseMinor} ELSE 0 END), 0)::text`,
      cogsMinor: sql<string>`COALESCE(SUM(CASE WHEN ${accounts.code} LIKE '51%' THEN ${journalLines.debitBaseMinor} - ${journalLines.creditBaseMinor} ELSE 0 END), 0)::text`,
    })
    .from(journalLines)
    .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
    .innerJoin(accounts, eq(journalLines.accountId, accounts.id))
    .where(and(
      eq(journalLines.organizationId, organizationId),
      eq(journalEntries.organizationId, organizationId),
      eq(accounts.organizationId, organizationId),
      inArray(journalEntries.status, ['posted', 'reversed'])
    ))
    .groupBy(journalLines.businessUnitId);
  const plByUnit = new Map<string, UnitPl>();

  for (const row of rows) {
    if (row.businessUnitId) {
      plByUnit.set(row.businessUnitId, { rev: BigInt(row.revenueMinor), cogs: BigInt(row.cogsMinor) });
    }
  }

  return plByUnit;
}

export function visibleClearings(rows: ClearingRow[], hideCost: boolean): ClearingRow[] {
  return hideCost ? rows.filter((c) => !isCostDerivedClearing(c)) : rows;
}

function netClearingByUnit(clearingRows: ClearingRow[]): Map<string, bigint> {
  const net = new Map<string, bigint>();

  for (const c of clearingRows) {
    if (c.toUnitId) {
      net.set(c.toUnitId, (net.get(c.toUnitId) ?? 0n) + c.amountMinor);
    }

    if (c.fromUnitId) {
      net.set(c.fromUnitId, (net.get(c.fromUnitId) ?? 0n) - c.amountMinor);
    }
  }

  return net;
}

export function buildKhataUnitSummaries(params: {
  units: UnitRow[];
  clearings: ClearingRow[];
  plByUnit: Map<string, UnitPl>;
  billedByUnit: Map<string, bigint>;
  openByUnit: Map<string, bigint>;
  cashByUnit: Map<string, bigint>;
  hideCost: boolean;
}) {
  const { hideCost } = params;
  const interUnitByUnit = netClearingByUnit(params.clearings);

  return params.units.map((unit) => {
    const pl = params.plByUnit.get(unit.id) ?? { rev: 0n, cogs: 0n };

    return {
      id: unit.id, code: unit.code, name: unit.name, colorHex: unit.colorHex, priorityRank: unit.priorityRank,
      totalBilled: minorToNumber(params.billedByUnit.get(unit.id) ?? 0n),
      cashCollected: minorToNumber(params.cashByUnit.get(unit.id) ?? 0n),
      openReceivable: minorToNumber(params.openByUnit.get(unit.id) ?? 0n),
      interUnitDue: minorToNumber(interUnitByUnit.get(unit.id) ?? 0n),
      revenue: minorToNumber(pl.rev),
      cogs: hideCost ? 0 : minorToNumber(pl.cogs),
      grossProfit: hideCost ? 0 : minorToNumber(pl.rev - pl.cogs),
    };
  });
}

export function mapKhataOrg(org: typeof organizations.$inferSelect) {
  return {
    id: org.id, name: org.name, baseCurrency: org.baseCurrency, fiscalMode: org.fiscalMode,
    planCode: 'executive', businessUnitLabel: org.businessUnitLabel, trancheDefaultMode: org.trancheDefaultMode,
  };
}
