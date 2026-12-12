import { mulBps, type CommissionTaxBasis, type MinorUnits } from '@tezaccount/shared';
import { AccountingValidationError } from './errors.js';

export interface CommissionCalcInput {
  subtotalMinor: MinorUnits;
  discountMinor: MinorUnits;
  taxMinor: MinorUnits;
  taxBasis: CommissionTaxBasis;
  commissionRateBps: number;
}

export interface CommissionCalcResult {
  basisMinor: MinorUnits;
  commissionMinor: MinorUnits;
}

export function computeSalesCommission(input: CommissionCalcInput): CommissionCalcResult {
  if (input.commissionRateBps < 0 || input.commissionRateBps > 10_000) {
    throw new AccountingValidationError('Commission rate (bps) must be between 0 and 10000', 'INVALID_COMMISSION_RATE');
  }

  const netExTax = input.subtotalMinor - input.discountMinor;
  const basisMinor = input.taxBasis === 'inc_tax' ? netExTax + input.taxMinor : netExTax;

  if (basisMinor <= 0n || input.commissionRateBps === 0) {
    return { basisMinor: basisMinor > 0n ? basisMinor : 0n, commissionMinor: 0n };
  }

  return {
    basisMinor,
    commissionMinor: mulBps(basisMinor, input.commissionRateBps),
  };
}

export function computeTargetAttainmentPct(actualMinor: MinorUnits, targetMinor: MinorUnits): number {
  if (targetMinor <= 0n) {
    return 0;
  }

  return Number(((Number(actualMinor) / Number(targetMinor)) * 100).toFixed(2));
}

interface BrandCommissionInput {
  eligible: boolean;
  employeeRateBps: number;
  brandRateBps?: number | null;
  lineTotalMinor: bigint;
  taxMinor: bigint;
  taxBasis: CommissionTaxBasis;
}

export function quoteLineCommission(input: BrandCommissionInput) {
  const source = input.brandRateBps == null ? 'salesperson' : 'brand';
  const commissionRateBps = input.eligible ? input.brandRateBps ?? input.employeeRateBps : 0;
  const calc = computeSalesCommission({
    subtotalMinor: input.lineTotalMinor - input.taxMinor, discountMinor: 0n,
    taxMinor: input.taxMinor, taxBasis: input.taxBasis, commissionRateBps,
  });

  return {
    commissionSource: input.eligible ? source : 'ineligible', commissionRateBps,
    commissionTaxBasis: input.taxBasis, commissionBasisMinor: calc.basisMinor, commissionMinor: calc.commissionMinor,
  };
}

export function netLineCommission(
  line: { total: bigint; tax: bigint; basis: bigint; amount: bigint; rate: number; taxBasis: CommissionTaxBasis },
  adjustments: { credit: bigint; creditTax: bigint; allowance: bigint }
) {
  const { credit, creditTax, allowance } = adjustments;

  if (!credit && !allowance) {
    return { total: line.total, basisMinor: line.basis, commissionMinor: line.amount };
  }

  const afterCredit = line.total - credit;
  const total = afterCredit > allowance ? afterCredit - allowance : 0n;
  const tax = afterCredit > 0n ? (line.tax - creditTax) * total / afterCredit : 0n;
  const calc = computeSalesCommission({
    subtotalMinor: total - tax, discountMinor: 0n, taxMinor: tax,
    taxBasis: line.taxBasis, commissionRateBps: line.rate,
  });

  return { total, ...calc };
}
