import type { BillExpRow, BillProdRow } from './supplier-bill-lines-section';

function isPartialProd(r: BillProdRow): boolean {
  if (r.serialNumber?.trim() && (!r.productId || Number(r.qty) !== 1)) {
    return true;
  }

  if (!r.productId && !r.unitCost.trim()) {
    return false;
  }

  return !(r.productId && Number(r.qty) > 0 && Number(r.unitCost) > 0);
}

function hasAnyExp(r: BillExpRow): boolean {
  return Boolean(r.accountCode || r.description.trim() || r.amount.trim() || r.assetCode?.trim());
}

function isPartialExp(r: BillExpRow): boolean {
  const role = r.lineRole ?? 'expense';

  if (!hasAnyExp(r)) {
    return false;
  }

  if (role === 'landed_cost_clearing') {
    return !(r.description.trim() && Number(r.amount) > 0);
  }

  if (role === 'fixed_asset') {
    const wdvValid =
      r.depreciationMethod !== 'wdv' || (Number(r.wdvRatePct) > 0 && Number(r.wdvRatePct) <= 100);

    return !(
      r.accountCode &&
      r.description.trim() &&
      Number(r.amount) > 0 &&
      Boolean(r.assetCode?.trim()) &&
      Number(r.usefulLifeMonths ?? '60') > 0 &&
      wdvValid
    );
  }

  return !(r.accountCode && r.description.trim() && Number(r.amount) > 0);
}

export function hasPartialBillRows(prods: BillProdRow[], exps: BillExpRow[]): boolean {
  return prods.some(isPartialProd) || exps.some(isPartialExp);
}

export function isBillProdRowComplete(r: BillProdRow): boolean {
  return Boolean(r.productId) && !isPartialProd(r);
}

export function isBillExpRowComplete(r: BillExpRow): boolean {
  return hasAnyExp(r) && !isPartialExp(r);
}
