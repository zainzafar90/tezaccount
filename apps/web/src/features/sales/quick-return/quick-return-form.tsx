import { CURRENCY_BY_CODE, formatMinor, type SalesCreditRefundMode } from '@tezaccount/shared';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../../app/api-error-message';
import { isolateLtr } from '../../../app/format-currency';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Select } from '../../../components/ui/select';
import type { ClaimResolutionKind, ClaimSurplusMode } from '../../khata/khata.types';
import { useMastersSearch } from '../../masters/masters-search.api';
import { stockLotLabel } from '../stock-lot-label';
import type { ReturnableLineDto } from './quick-return.api';
import { previewQuickReturn, ReturnRefundPicker } from './return-refund-picker';

type ReturnMode = 'return_good' | 'warranty_claim';

export interface QuickReturnFormProps {
  line: ReturnableLineDto; allowCredit: boolean; allowClaim: boolean; currencyPrefix: string; mode: ReturnMode;
  resolution: ClaimResolutionKind; replacementLotId: string; surplusMode: ClaimSurplusMode; refundMode: SalesCreditRefundMode;
  refundBankCode: string; bankAccounts: Array<{ code: string; name: string }>;
  qtyStr: string; docDate: string; approvedAmount: string; notes: string; managerOverrideExpired: boolean;
  onReplacementLot: (id: string) => void;
  onChangeMode: (m: ReturnMode) => void;
  onChangeResolution: (r: ClaimResolutionKind) => void;
  onChangeSurplusMode: (s: ClaimSurplusMode) => void;
  onChangeRefundMode: (m: SalesCreditRefundMode) => void;
  onChangeRefundBankCode: (code: string) => void;
  onChangeQty: (q: string) => void;
  onChangeDate: (d: string) => void;
  onChangeApprovedAmount: (a: string) => void;
  onChangeNotes: (n: string) => void;
  onToggleOverrideExpired: (v: boolean) => void;
}

function SwapLotPicker({ productId, qty, value, onChange }: { productId: string; qty: number; value: string; onChange: (id: string) => void }) {
  const { t } = useTranslation('sales');
  const query = useMastersSearch('products', '', true, 1, { ids: [productId] });
  const product = query.data?.items.find(row => row.id === productId);
  const options = (product?.lots ?? []).filter(lot => lot.qtyRemaining >= qty || lot.id === value);

  return (
    <div className="space-y-1 text-xs">
      <Select label={t('quickReturn.replacementLot')} value={value} onChange={onChange}
        options={[
          { value: '', label: t('quickReturn.autoLot') },
          ...options.map(lot => ({ value: lot.id, label: stockLotLabel(lot) + ' · ' + t('lines.stockQty', { qty: lot.qtyRemaining }) })),
        ]}
      />
      {query.isError && <span role="alert">{apiErrorMessage(query.error)}</span>}
      {!query.isFetching && value && !options.some(lot => lot.id === value && lot.qtyRemaining >= qty) && (
        <span role="alert">{t('quickReturn.lotUnavailable')}</span>
      )}
    </div>
  );
}

export function QuickReturnForm({
  line, allowCredit, allowClaim, currencyPrefix, mode, resolution, surplusMode, refundMode, refundBankCode, bankAccounts,
  qtyStr, docDate, approvedAmount, notes, managerOverrideExpired, replacementLotId, onReplacementLot,
  onChangeMode, onChangeResolution, onChangeSurplusMode, onChangeRefundMode, onChangeRefundBankCode,
  onChangeQty, onChangeDate, onChangeApprovedAmount, onChangeNotes, onToggleOverrideExpired,
}: QuickReturnFormProps) {
  const { t } = useTranslation('sales');
  const digits = line.baseDigits ?? CURRENCY_BY_CODE.get(currencyPrefix)?.minorDigits ?? 2;
  const stepStr = digits === 0 ? '1' : (10 ** -digits).toFixed(digits);
  const qtyNum = Math.min(Math.max(Number(qtyStr) || 0, 0), line.returnableQty);
  const { projected, amountMinor, maxAllowanceMajor, surplusCredit, surplusMinor, isWalkIn, isDirectSwap, isPartialAllowance } = previewQuickReturn({
    line, qtyNum, mode, resolution, approvedAmount, surplusMode, refundMode, baseDigits: digits,
  });
  const money = (minor: bigint) => isolateLtr(formatMinor(minor, currencyPrefix, digits));

  return (
    <div className="space-y-4 rounded-xl border border-zinc-950/10 bg-zinc-50/70 p-4 dark:border-white/10 dark:bg-white/[3%]">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {([
          { value: 'return_good', enabled: allowCredit, active: 'border-emerald-600 bg-emerald-500/10 dark:border-emerald-500',
            title: t('quickReturn.modes.returnGoodTitle'), hint: t('quickReturn.modes.returnGoodHint') },
          { value: 'warranty_claim', enabled: allowClaim, active: 'border-amber-500 bg-amber-500/10 dark:border-amber-400',
            title: t('quickReturn.modes.warrantyTitle'), hint: t('quickReturn.modes.warrantyHint') },
        ] as const).map((opt) => (
          <button
            key={opt.value} type="button" disabled={!opt.enabled} onClick={() => onChangeMode(opt.value)}
            className={`cursor-pointer rounded-xl border p-3 text-start transition disabled:cursor-not-allowed disabled:opacity-50 ${
              mode === opt.value ? opt.active : 'border-zinc-950/10 bg-white dark:border-white/10 dark:bg-zinc-950/60'
            }`}
          >
            <p className="text-base sm:text-xs font-semibold text-zinc-950 dark:text-white">{opt.title}</p>
            <p className="mt-0.5 text-base sm:text-[11px] text-zinc-500 dark:text-zinc-400">{opt.hint}</p>
          </button>
        ))}
      </div>

      {mode === 'warranty_claim' && (
        <div className="flex flex-wrap gap-1.5">
          {([
            { id: 'invoice_credit', label: t('quickReturn.resolutions.invoice_credit') },
            { id: 'direct_swap', label: t('quickReturn.resolutions.direct_swap') },
            { id: 'partial_allowance', label: t('quickReturn.resolutions.partial_allowance') },
          ] as const).map((r) => (
            <button
              key={r.id} type="button" onClick={() => onChangeResolution(r.id)}
              className={`min-h-12 cursor-pointer rounded-lg border px-2.5 sm:min-h-0 py-1.5 text-base sm:text-xs font-medium transition ${
                resolution === r.id
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-zinc-950/10 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-white/10'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      )}

      {isDirectSwap && (
        <SwapLotPicker productId={line.productId} qty={qtyNum} value={replacementLotId} onChange={onReplacementLot} />
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="text-base sm:text-xs font-medium text-zinc-700 dark:text-zinc-300">{t('lines.columns.qty')}</span>
            <div className="flex items-center gap-1">
              {line.returnableQty > 1 && (
                <Button type="button" size="xs" variant="ghost" onClick={() => onChangeQty('1')}>1</Button>
              )}
              <Button type="button" size="xs" variant="ghost" onClick={() => onChangeQty(String(line.returnableQty))}>
                {t('credit.fullQty', { qty: line.returnableQty })}
              </Button>
            </div>
          </div>
          <Input
            type="number" readOnly={Boolean(line.serialNumber)} min={line.serialNumber ? 1 : 0.0001} max={line.returnableQty}
            step={line.serialNumber ? 1 : 0.0001} aria-label={t('lines.columns.qty')} inputMode="decimal"
            value={qtyStr} onChange={(e) => onChangeQty(e.target.value)} isMono required
          />
        </div>

        <Input type="date" label={t('quickReturn.date')} value={docDate} onChange={(e) => onChangeDate(e.target.value)} required />

        {isPartialAllowance && (
          <Input
            type="number" min={stepStr} max={maxAllowanceMajor} step={stepStr} label={t('quickReturn.allowanceAmount')}
            value={approvedAmount} onChange={(e) => onChangeApprovedAmount(e.target.value)} isMono required
          />
        )}
        <Input
          label={t('credit.reasonNotes')} value={notes} maxLength={500}
          onChange={(e) => onChangeNotes(e.target.value)} placeholder={t('quickReturn.reasonPlaceholder')}
        />
      </div>

      {mode === 'return_good' && surplusMinor > 0n && (
        <ReturnRefundPicker
          surplusAmount={surplusCredit} surplusMinor={surplusMinor} baseDigits={digits} isWalkIn={isWalkIn}
          refundMode={refundMode} refundBankCode={refundBankCode} bankAccounts={bankAccounts} currencyPrefix={currencyPrefix}
          onChangeRefundMode={onChangeRefundMode} onChangeBankCode={onChangeRefundBankCode}
        />
      )}

      {mode === 'warranty_claim' && surplusMinor > 0n && (
        <Select
          label={t('quickReturn.surplusLabel')} value={surplusMode} onChange={(v) => onChangeSurplusMode(v as ClaimSurplusMode)}
          options={[
            { value: 'unit_customer_credit', label: t('quickReturn.surplus.unit_customer_credit') },
            { value: 'cross_offset_with_clearing', label: t('quickReturn.surplus.cross_offset_with_clearing') },
            { value: 'cash_refund', label: t('quickReturn.surplus.cash_refund') },
          ]}
        />
      )}

      {mode === 'warranty_claim' && line.warrantyStatus === 'expired' && (
        <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-base sm:text-xs text-rose-700 dark:text-rose-300">
          <input
            type="checkbox" checked={managerOverrideExpired} onChange={(e) => onToggleOverrideExpired(e.target.checked)}
            className="size-5 shrink-0 accent-rose-600 sm:size-4"
          />
          <span>{t('quickReturn.overrideExpired')}</span>
        </label>
      )}

      <div role="status" className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-base sm:text-xs text-emerald-900 dark:text-emerald-200">
        {isDirectSwap
          ? t('quickReturn.previewSwap', { invoice: line.invoiceNumber, qty: qtyNum })
          : t('quickReturn.previewCut', {
              amount: money(amountMinor),
              invoice: line.invoiceNumber,
              afterBalance: money(projected.invoiceAfter),
            })}
        {projected.customerAfter !== undefined && (
          <p className="mt-1 font-semibold">{t('quickReturn.afterCustomer', { amount: money(projected.customerAfter) })}</p>
        )}
      </div>
    </div>
  );
}
