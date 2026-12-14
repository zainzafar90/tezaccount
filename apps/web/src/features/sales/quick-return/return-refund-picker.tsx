import { projectReturn, prorateReturnMinor } from '@tezaccount/accounting-core';
import {
  formatMinor, isWalkInCustomerName, minorToDecimalString, minorToNumber, toMinor, type SalesCreditRefundMode,
} from '@tezaccount/shared';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency, isolateLtr } from '../../../app/format-currency';
import { Select } from '../../../components/ui/select';
import type { ClaimResolutionKind, ClaimSurplusMode } from '../../khata/khata.types';
import type { ReturnableLineDto } from './quick-return.api';

function toScaledQty(qty: number): bigint {
  return toMinor(qty, 4);
}

export function resolveDrawerRefundMode(surplusAmount: number, isWalkIn: boolean, selectedMode: SalesCreditRefundMode): SalesCreditRefundMode | undefined {
  if (toMinor(surplusAmount) <= 0n) {
    return undefined;
  }

  return isWalkIn ? 'cash_refund' : selectedMode;
}

export function estimateSingleLineReturnSurplus(params: {
  qty: number;
  unitNetRate: number;
  unitRemaining: number;
  unitRemainingMinor?: string;
  lineTotalMinor?: string;
  qtySold?: number;
  qtyCredited?: number;
  qtyClaimed?: number;
  baseDigits?: number;
}): { estCredit: number; surplus: number; estMinor: bigint; surplusMinor: bigint } {
  const digits = params.baseDigits ?? 2;
  const safeQty = Number.isFinite(params.qty) && params.qty > 0 ? params.qty : 0;
  const qtyScaled = toScaledQty(safeQty);
  const estMinor = params.lineTotalMinor && params.qtySold
    ? prorateReturnMinor(BigInt(params.lineTotalMinor), toScaledQty(params.qtySold), qtyScaled, toScaledQty(params.qtyCredited ?? 0) + toScaledQty(params.qtyClaimed ?? 0))
    : prorateReturnMinor(toMinor(params.unitNetRate, digits), 10000n, qtyScaled);
  const remMinor = params.unitRemainingMinor !== undefined ? BigInt(params.unitRemainingMinor) : toMinor(Math.max(0, params.unitRemaining), digits);
  const surplusMinor = estMinor > remMinor ? estMinor - remMinor : 0n;

  return { estCredit: minorToNumber(estMinor), surplus: minorToNumber(surplusMinor), estMinor, surplusMinor };
}

export function estimateCreditReturnSurplus(params: {
  lines: Array<{ id: string; businessUnitId?: string; unitName: string; qty: number; creditedQty?: number; lineTotal: number }>;
  slices: Array<{ businessUnitId?: string; unitName: string; remaining: number }>;
  qtyByLine: Record<string, string>;
  fallbackBalanceDue: number;
}): number {
  const returnByUnit = new Map<string, bigint>();

  for (const line of params.lines) {
    const qty = Number(params.qtyByLine[line.id] ?? '0');

    if (Number.isFinite(qty) && qty > 0 && line.qty > 0) {
      const key = line.businessUnitId ?? line.unitName;
      const lineTotalMinor = toMinor(line.lineTotal);
      const origQtyScaled = toScaledQty(line.qty);
      const priorScaled = toScaledQty(line.creditedQty ?? 0);
      const reqScaled = toScaledQty(qty);
      const lineCreditMinor = prorateReturnMinor(lineTotalMinor, origQtyScaled, reqScaled, priorScaled);

      returnByUnit.set(key, (returnByUnit.get(key) ?? 0n) + lineCreditMinor);
    }
  }

  const sliceRemByUnit = new Map(params.slices.map((s) => [s.businessUnitId ?? s.unitName, toMinor(Math.max(0, s.remaining))]));
  const fallbackMinor = toMinor(Math.max(0, params.fallbackBalanceDue));
  let totalSurplusMinor = 0n;

  for (const [unitKey, amtMinor] of returnByUnit.entries()) {
    const remMinor = sliceRemByUnit.get(unitKey) ?? fallbackMinor;

    if (amtMinor > remMinor) {
      totalSurplusMinor += amtMinor - remMinor;
    }
  }

  return minorToNumber(totalSurplusMinor);
}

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

export interface ReturnRefundPickerProps {
  surplusAmount: number;
  surplusMinor?: bigint;
  baseDigits?: number;
  isWalkIn: boolean;
  refundMode: SalesCreditRefundMode;
  refundBankCode: string;
  bankAccounts: Array<{ code: string; name: string }>;
  currencyPrefix: string;
  onChangeRefundMode: (mode: SalesCreditRefundMode) => void;
  onChangeBankCode: (code: string) => void;
}

export function ReturnRefundPicker({
  surplusAmount, surplusMinor, baseDigits = 2, isWalkIn, refundMode, refundBankCode, bankAccounts, currencyPrefix,
  onChangeRefundMode, onChangeBankCode,
}: ReturnRefundPickerProps) {
  const { t } = useTranslation('sales');
  const effectiveMinor = surplusMinor ?? toMinor(surplusAmount, baseDigits);

  if (effectiveMinor <= 0n) {
    return null;
  }

  const effectiveMode: SalesCreditRefundMode = isWalkIn ? 'cash_refund' : refundMode;
  const formattedSurplus = isolateLtr(
    surplusMinor !== undefined ? formatMinor(surplusMinor, currencyPrefix, baseDigits) : formatDisplayCurrency(surplusAmount, currencyPrefix)
  );

  return (
    <div className="space-y-2.5 rounded-lg border border-sky-500/25 bg-sky-500/[6%] p-3">
      <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">{t('quickReturn.refund.heading', { amount: formattedSurplus })}</p>

      {isWalkIn ? (
        <p className="text-[11px] text-zinc-600 dark:text-zinc-300">{t('quickReturn.refund.walkInCashOnly')}</p>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {([
            { value: 'cash_refund', title: t('quickReturn.refund.cashTitle'), hint: t('quickReturn.refund.cashHint') },
            { value: 'credit_khata', title: t('quickReturn.refund.creditTitle'), hint: t('quickReturn.refund.creditHint') },
          ] as const).map((opt) => (
            <button
              key={opt.value} type="button" onClick={() => onChangeRefundMode(opt.value)}
              className={`cursor-pointer rounded-lg border p-2.5 text-start transition ${
                effectiveMode === opt.value
                  ? 'border-emerald-600 bg-emerald-500/10 dark:border-emerald-500'
                  : 'border-zinc-950/10 bg-white dark:border-white/10 dark:bg-zinc-950/60'
              }`}
            >
              <p className="text-xs font-semibold text-zinc-950 dark:text-white">{opt.title}</p>
              <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">{opt.hint}</p>
            </button>
          ))}
        </div>
      )}

      {effectiveMode === 'cash_refund' && bankAccounts.length > 0 && (
        <Select
          label={t('quickReturn.refund.payFromAccount')} value={refundBankCode} onChange={onChangeBankCode}
          options={bankAccounts.map((b) => ({ value: b.code, label: `${b.code} · ${b.name}` }))}
        />
      )}
    </div>
  );
}
