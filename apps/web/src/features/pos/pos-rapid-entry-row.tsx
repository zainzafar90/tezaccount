import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatMinor, minorStringToBigInt, toMinor } from '@tezaccount/shared';
import { formatDisplayCurrency } from '../../app/format-currency';
import { COMPLETE_RAPID_RATE_RE, MAX_POS_LINE_QTY, normalizeRapidRate, RAPID_DECIMAL_RE, validateRapidQtyInput } from './pos-cart-lines';
import type { PosCartLine } from './pos-cart-panel';

export interface PosRapidEntryRowProps {
  index: number;
  item: PosCartLine;
  lineTotalMinor?: string;
  returnToSearchOnTab: boolean;
  currencyPrefix: string;
  canOverridePrice: boolean;
  locked: boolean;
  registerQtyRef: (productId: string, el: HTMLInputElement | null) => void;
  onSetQty: (productId: string, qty: number) => void;
  onSetCustomPrice: (productId: string, priceStr: string) => void;
  onRemoveItem: (productId: string) => void;
  onFocusSearch: () => void;
  onPendingEditChange?: (productId: string, pending: boolean) => void;
}

const isImeKey = (e: KeyboardEvent<HTMLInputElement>) => Boolean(e.nativeEvent.isComposing || e.keyCode === 229 || e.nativeEvent.keyCode === 229);
const CELL_INPUT_CLS = 'font-mono-num h-7 w-full rounded-md border border-transparent bg-[var(--ui-bg-field)] px-2 text-end text-[13px] text-[var(--ui-fg-base)] outline-none ring-1 ring-[var(--ui-border-base)] transition hover:bg-[var(--ui-bg-field-hover)] focus:border-[var(--ui-accent-border)] focus:bg-[var(--ui-bg-base)] focus:ring-0 focus:shadow-[var(--ui-shadow-focus)] disabled:opacity-50';

export function PosRapidEntryRow({
  index, item, lineTotalMinor, returnToSearchOnTab, currencyPrefix, canOverridePrice, locked,
  registerQtyRef, onSetQty, onSetCustomPrice, onRemoveItem, onFocusSearch, onPendingEditChange,
}: PosRapidEntryRowProps) {
  const { t } = useTranslation(['pos', 'common']);
  const [qtyText, setQtyText] = useState(String(item.qty));
  const [rateText, setRateText] = useState(item.customUnitPrice ?? String(item.unitPrice));
  const editingRateRef = useRef(false);
  const rateDirtyRef = useRef(false);
  const qtyCheck = validateRapidQtyInput(qtyText);
  const trimmedRate = rateText.trim();
  const hasPendingRate = canOverridePrice && rateDirtyRef.current && (!COMPLETE_RAPID_RATE_RE.test(trimmedRate) || trimmedRate !== (item.customUnitPrice ?? String(item.unitPrice)));
  const hasPendingEdit = qtyCheck.invalid || qtyCheck.parsed === null || qtyCheck.parsed !== item.qty || hasPendingRate;

  useEffect(() => setQtyText(String(item.qty)), [item.qty]);
  useEffect(() => {
    if (!editingRateRef.current || !rateDirtyRef.current) {
      rateDirtyRef.current = false;
      setRateText(item.customUnitPrice ?? String(item.unitPrice));
    }
  }, [item.customUnitPrice, item.unitPrice]);

  useEffect(() => {
    onPendingEditChange?.(item.productId, hasPendingEdit);

    return () => onPendingEditChange?.(item.productId, false);
  }, [item.productId, hasPendingEdit, onPendingEditChange]);

  function handleQtyChange(raw: string) {
    setQtyText(raw);
    const next = validateRapidQtyInput(raw);

    if (!next.invalid && next.parsed !== null) {
      onSetQty(item.productId, next.parsed);
    }
  }

  function handleQtyBlur() {
    if (qtyText.trim() === '0') {
      onRemoveItem(item.productId);
    } else if (qtyText.trim() === '') {
      setQtyText(String(item.qty));
    }
  }

  function handleQtyKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (isImeKey(event)) {
      return;
    }

    if (event.key === 'Enter' && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();

      if (qtyText.trim() === '0') {
        onRemoveItem(item.productId);
        onFocusSearch();
      } else if (!qtyCheck.invalid && qtyCheck.parsed !== null) {
        onFocusSearch();
      }

      return;
    }

    if (event.key === 'Tab' && !event.shiftKey && !canOverridePrice && returnToSearchOnTab && !qtyCheck.invalid) {
      event.preventDefault();
      onFocusSearch();
    }
  }

  function handleRateChange(raw: string) {
    if (!RAPID_DECIMAL_RE.test(raw)) {
      return;
    }

    rateDirtyRef.current = true;
    setRateText(raw);

    if (raw === '' || COMPLETE_RAPID_RATE_RE.test(raw)) {
      onSetCustomPrice(item.productId, raw);
    }
  }

  function commitRate() {
    editingRateRef.current = false;

    if (!rateDirtyRef.current) {
      setRateText(item.customUnitPrice ?? String(item.unitPrice));

      return;
    }

    rateDirtyRef.current = false;
    const normalized = normalizeRapidRate(rateText);

    setRateText(normalized ?? String(item.unitPrice));
    onSetCustomPrice(item.productId, normalized ?? '');
  }

  function handleRateKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (isImeKey(event)) {
      return;
    }

    if (event.key === 'Enter' && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      commitRate();
      onFocusSearch();

      return;
    }

    if (event.key === 'Tab' && !event.shiftKey && returnToSearchOnTab) {
      event.preventDefault();
      commitRate();
      onFocusSearch();
    }
  }

  const unitMinor = item.unitPriceMinor !== undefined ? minorStringToBigInt(item.unitPriceMinor) : toMinor(item.unitPrice);
  const lineTotalMinorBigInt = lineTotalMinor !== undefined ? minorStringToBigInt(lineTotalMinor) : unitMinor * BigInt(item.qty);
  const qtyErrorText = qtyCheck.tooLarge
    ? t('page.toast.maxQtyExceeded', { max: MAX_POS_LINE_QTY.toLocaleString() })
    : t('rapid.qtyWholeError', { max: MAX_POS_LINE_QTY.toLocaleString() });

  return (
    <tr data-pos-rapid-row={item.productId} className="border-b border-[var(--ui-border-base)] transition-colors hover:bg-[var(--ui-bg-base-hover)]">
      <td className="font-mono-num px-3 py-2 text-xs text-[var(--ui-fg-muted)]">{index + 1}</td>
      <td className="px-2 py-2">
        <span className="block truncate text-[13px] font-medium text-[var(--ui-fg-base)]" title={item.name}>{item.name}</span>
        {qtyCheck.invalid && (
          <p role="alert" className="mt-0.5 text-[11px] font-medium text-rose-600 dark:text-rose-400">{qtyErrorText}</p>
        )}
      </td>
      <td className="px-2 py-1.5">
        <input
          ref={(el) => registerQtyRef(item.productId, el)} type="text" inputMode="numeric" aria-invalid={qtyCheck.invalid}
          aria-label={t('rapid.qtyAria', { name: item.name })} data-pos-line-qty={item.productId} disabled={locked}
          value={qtyText} onFocus={(e) => e.currentTarget.select()} onChange={(e) => handleQtyChange(e.target.value)}
          onBlur={handleQtyBlur} onKeyDown={handleQtyKeyDown}
          className={qtyCheck.invalid ? `${CELL_INPUT_CLS} ring-rose-500 focus:border-rose-500` : CELL_INPUT_CLS}
        />
      </td>
      <td className="px-2 py-1.5 text-end">
        {canOverridePrice ? (
          <input
            type="text" inputMode="decimal" aria-label={t('rapid.rateAria', { name: item.name })}
            data-pos-line-rate={item.productId} disabled={locked} value={rateText}
            onFocus={(e) => {
              editingRateRef.current = true;
              e.currentTarget.select();
            }}
            onChange={(e) => handleRateChange(e.target.value)} onBlur={commitRate} onKeyDown={handleRateKeyDown} className={CELL_INPUT_CLS}
          />
        ) : (
          <div className="inline-flex items-center justify-end gap-1">
            <span className="font-mono-num text-[13px] text-[var(--ui-fg-subtle)]" dir="ltr">
              {formatDisplayCurrency(item.unitPrice, currencyPrefix)}
            </span>
            {item.customUnitPrice && (
              <button
                type="button" disabled={locked} onClick={() => onSetCustomPrice(item.productId, '')}
                className="cursor-pointer rounded bg-amber-100 px-1 py-0.5 text-[10px] font-medium text-amber-900 hover:bg-amber-200 dark:bg-amber-500/20 dark:text-amber-200"
              >
                {t('common:actions.reset')}
              </button>
            )}
          </div>
        )}
      </td>
      <td className="font-mono-num px-3 py-2 text-end text-[13px] font-medium text-[var(--ui-fg-base)]" dir="ltr">
        {formatMinor(lineTotalMinorBigInt, currencyPrefix)}
      </td>
      <td className="px-2 py-1.5 text-center">
        <button
          type="button" tabIndex={-1} disabled={locked} aria-label={t('cart.removeItem')} data-pos-line-control="remove"
          onClick={() => {
            onRemoveItem(item.productId);
            onFocusSearch();
          }}
          className="inline-flex size-6 cursor-pointer items-center justify-center rounded-md text-[var(--ui-fg-muted)] transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
        >
          <X className="size-3.5" />
        </button>
      </td>
    </tr>
  );
}
