import { projectReturn } from '@tezaccount/accounting-core';
import { isWalkInCustomerName, minorToDecimalString, minorToNumber, toMinor, type SalesCreditRefundMode } from '@tezaccount/shared';
import type { ClaimResolutionKind, ClaimSurplusMode } from '../../khata/khata.types';
import type { ReturnableLineDto } from './quick-return.api';
import { estimateSingleLineReturnSurplus } from './return-refund-picker';

function parseScaledAmountMinor(raw: string, baseDigits: number): bigint {
  const trimmed = raw.trim();

  if (!trimmed || !/^\d+(\.\d{1,4})?$/.test(trimmed)) {
    return 0n;
  }

  return toMinor(trimmed, baseDigits);
}

export function previewQuickReturn(input: {
  line: ReturnableLineDto;
  qtyNum: number;
  mode: 'return_good' | 'warranty_claim';
  resolution: ClaimResolutionKind;
  approvedAmount: string;
  surplusMode: ClaimSurplusMode;
  refundMode: SalesCreditRefundMode;
  baseDigits?: number;
}) {
  const { line, qtyNum, mode, resolution, approvedAmount, surplusMode, refundMode } = input;
  const digits = input.baseDigits ?? line.baseDigits ?? 2;
  const isDirectSwap = mode === 'warranty_claim' && resolution === 'direct_swap';
  const isPartialAllowance = mode === 'warranty_claim' && resolution === 'partial_allowance';
  const unitRemaining = line.unitSliceRemaining ?? line.invoiceBalanceDue;
  const isWalkIn = isWalkInCustomerName(line.customerName);
  const good = mode === 'return_good';
  const lineEst = estimateSingleLineReturnSurplus({
    ...line, qty: qtyNum, unitRemaining, unitRemainingMinor: line.unitSliceRemainingMinor, baseDigits: digits,
  });
  const partial = parseScaledAmountMinor(approvedAmount, digits);
  const amountMinor = isPartialAllowance ? partial : lineEst.estMinor;
  const unitDueMinor = line.unitSliceRemainingMinor !== undefined ? BigInt(line.unitSliceRemainingMinor) : toMinor(unitRemaining, digits);
  const invoiceDueMinor = line.invoiceBalanceDueMinor !== undefined ? BigInt(line.invoiceBalanceDueMinor) : toMinor(line.invoiceBalanceDue, digits);
  const projected = projectReturn({
    amount: isDirectSwap ? 0n : amountMinor, unitDue: unitDueMinor, invoiceDue: invoiceDueMinor,
    customerBalance: line.customerBalanceMinor === undefined ? undefined : BigInt(line.customerBalanceMinor),
    crossOffset: !good && surplusMode === 'cross_offset_with_clearing',
    refundCash: good ? isWalkIn || refundMode === 'cash_refund' : surplusMode === 'cash_refund',
  });
  const surplusCredit = minorToNumber(projected.surplus);
  const maxAllowanceMajor = minorToDecimalString(lineEst.estMinor, digits);

  return {
    projected, amountMinor, maxAllowance: Number(maxAllowanceMajor), maxAllowanceMajor,
    surplusCredit, surplusMinor: projected.surplus, isWalkIn, isDirectSwap, isPartialAllowance,
  };
}
