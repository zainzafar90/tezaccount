import { createHash } from 'node:crypto';
import { computeFxRevaluationDeltaMinor } from '@tezaccount/accounting-core';
import { and, eq, gt, lt, or, ne } from 'drizzle-orm';
import { fxRevaluations as prior, type TezAccountTx } from '@tezaccount/db';
import type { FxPartyMode, FxPartyPreview, FxPartySelection, RunMonthEndRevaluationInput } from '@tezaccount/shared';
import { minorToDecimalString, normalizeExchangeRateString } from '@tezaccount/shared';
import { DomainError, ForbiddenError, StateConflictError } from '../../infra/errors.js';
import { resolveTenantDefaultsTx } from '../../infra/tenant-context.js';
import { resolveEffectiveExchangeRateTx } from './fx-context.helper.js';
import { collectFxExposuresTx, type FxExposureItem } from './fx-exposures.query.js';
import { fxModesTx } from './fx-party-policy.js';
import { lockFxAccountsTx } from './fx-posting.js';

interface FxEntry {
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

function amount(minor: bigint, digits: number) {
  return digits === 0 ? minor.toString() : minorToDecimalString(minor, digits);
}

function fxPreview(
  organizationId: string, branchId: string, mode: FxPartyMode, payload: RunMonthEndRevaluationInput,
  baseCurrency: string, digits: number, entries: FxEntry[]
): FxPartyPreview {
  const rows = entries.map(({ exp, closingRateStr, gainLossMinor, revaluedBaseMinor }) => ({
    partyId: exp.partyId,
    partyName: exp.partyName ?? exp.accountName,
    currencyCode: exp.currencyCode,
    closingRate: closingRateStr,
    foreignBalance: amount(exp.foreignBalanceMinor, exp.foreignDigits),
    historicalBase: amount(exp.historicalBaseMinor, digits),
    closingBase: amount(revaluedBaseMinor, digits),
    gainLoss: amount(gainLossMinor, digits),
  }));
  const digest = JSON.stringify([
    organizationId, branchId, mode, baseCurrency, payload.revaluationDate, payload.reversalDate,
    payload.notes, entries.map(({ exp }) => [exp.kind, exp.accountId]), rows,
  ]);
  const fingerprint = createHash('sha256').update(digest).digest('hex');

  return { baseCurrency, branchId, rows, mode, fingerprint };
}

async function checkPartyPeriods(
  tx: TezAccountTx, organizationId: string, payload: RunMonthEndRevaluationInput, entries: FxEntry[]
) {
  const selected = new Set(entries.filter(row => row.exp.partyId && row.gainLossMinor !== 0n)
    .map(({ exp }) => [exp.accountId, exp.partyId, exp.currencyCode].join(':')));

  if (!selected.size) {
    return;
  }

  const overlapping = await tx.select({
    accountId: prior.accountId, partyId: prior.partyId, currencyCode: prior.currencyCode,
  }).from(prior).where(and(
    eq(prior.organizationId, organizationId),
    lt(prior.revaluationDate, payload.reversalDate),
    gt(prior.reversalDate, payload.revaluationDate),
    or(ne(prior.revaluationDate, payload.revaluationDate), ne(prior.reversalDate, payload.reversalDate))
  ));

  if (overlapping.some(row => selected.has([row.accountId, row.partyId, row.currencyCode].join(':')))) {
    throw new StateConflictError('An existing party revaluation overlaps these dates. Check its reversal date.');
  }
}

export async function planFxTx(
  tx: TezAccountTx,
  organizationId: string,
  payload: FxPartySelection | RunMonthEndRevaluationInput,
  options: { canViewBanks?: boolean; lock?: boolean } = {}
): Promise<FxPlan> {
  if (payload.reversalDate <= payload.revaluationDate) {
    throw new DomainError('Reversal date must be strictly after revaluation date', 400, 'INVALID_REVERSAL_DATE');
  }

  const scope = 'partyType' in payload ? payload : undefined;
  const modes = await fxModesTx(tx, organizationId, options.lock);
  const mode = scope ? modes[scope.partyType] : 'post';

  if (options.lock) {
    await lockFxAccountsTx(tx, organizationId);
  }

  const { branchId } = await resolveTenantDefaultsTx(tx, organizationId);
  const { baseCurrency, baseDigits, exposures } = await collectFxExposuresTx(
    tx, organizationId, payload.revaluationDate, options.canViewBanks === true, scope
  );

  if (scope && new Set(exposures.map(exp => exp.partyId)).size !== scope.partyIds.length) {
    throw new StateConflictError('Selection has changed or has no open foreign balance. Refresh the party list.');
  }

  const entries: FxEntry[] = [];
  const rates = new Map<string, string>();

  for (const exp of exposures) {
    if (!scope && exp.kind === 'ap_control') {
      if ('bankAndLcOnly' in payload && payload.bankAndLcOnly) {
        continue;
      }

      if (modes.supplier !== 'post') {
        throw new ForbiddenError('Use the selected Supplier workflow or run banks and LCs only.');
      }
    }

    let closingRateStr = rates.get(exp.currencyCode);

    if (!closingRateStr) {
      const fx = await resolveEffectiveExchangeRateTx(tx, {
        organizationId, currencyCode: exp.currencyCode, asOfDate: payload.revaluationDate,
        explicitRate: payload.closingRates?.[exp.currencyCode],
      });

      closingRateStr = normalizeExchangeRateString(fx.rateStr);
      rates.set(exp.currencyCode, closingRateStr);
    }

    const delta = computeFxRevaluationDeltaMinor({
      foreignBalanceMinor: exp.foreignBalanceMinor, historicalBaseMinor: exp.historicalBaseMinor,
      closingRate: closingRateStr, foreignMinorDigits: exp.foreignDigits, baseMinorDigits: baseDigits,
    });

    entries.push({ exp, closingRateStr, ...delta });
  }

  await checkPartyPeriods(tx, organizationId, payload, entries);

  const preview = fxPreview(organizationId, branchId, mode, payload, baseCurrency, baseDigits, entries);

  return { branchId, baseCurrency, baseDigits, entries, preview };
}

export function requireCurrentFxPreview(plan: FxPlan, fingerprint?: string) {
  if (plan.preview.fingerprint !== fingerprint) {
    throw new StateConflictError('FX values or policy changed. Preview again before posting.', 'STALE_FX_PREVIEW');
  }
}
