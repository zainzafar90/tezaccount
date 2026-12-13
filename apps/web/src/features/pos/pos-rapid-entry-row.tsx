import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatMinor, minorStringToBigInt, toMinor } from '@tezaccount/shared';
import { formatDisplayCurrency } from '../../app/format-currency';
import {
  COMPLETE_RAPID_RATE_RE, isValidPosRateAmount, MAX_POS_LINE_QTY, normalizeRapidRate,
  RAPID_DECIMAL_RE, validateRapidQtyInput, type PosLineDraft,
} from './pos-cart-lines';
import type { PosCartLine } from './pos-cart-panel';

export interface PosRapidEntryRowProps {
  index: number; item: PosCartLine; lineTotalMinor?: string; draft?: PosLineDraft;
  returnToSearchOnTab: boolean; currencyPrefix: string; canOverridePrice: boolean; locked: boolean;
  registerQtyRef: (productId: string, el: HTMLInputElement | null) => void;
  onSetQty: (productId: string, qty: number) => void; onSetCustomPrice: (productId: string, priceStr: string) => void;
  onRemoveItem: (productId: string) => void; onFocusSearch: () => void;
  onDraftChange?: (productId: string, patch: Partial<PosLineDraft>) => void;
}

const isImeKey = (e: KeyboardEvent<HTMLInputElement>) => Boolean(e.nativeEvent.isComposing || e.keyCode === 229 || e.nativeEvent.keyCode === 229);
const CELL_INPUT_CLS = 'font-mono-num h-7 w-full rounded-md border border-transparent bg-[var(--ui-bg-field)] px-2 text-end text-[13px] text-[var(--ui-fg-base)] outline-none ring-1 ring-[var(--ui-border-base)] transition hover:bg-[var(--ui-bg-field-hover)] focus:border-[var(--ui-accent-border)] focus:bg-[var(--ui-bg-base)] focus:ring-0 focus:shadow-[var(--ui-shadow-focus)] disabled:opacity-50';

export function PosRapidEntryRow({
  index, item, lineTotalMinor, draft, returnToSearchOnTab, currencyPrefix, canOverridePrice, locked,
  registerQtyRef, onSetQty, onSetCustomPrice, onRemoveItem, onFocusSearch, onDraftChange,
}: PosRapidEntryRowProps) {
  const { t } = useTranslation(['pos', 'common']);
  const [localQty, setLocalQty] = useState(draft?.qtyText ?? String(item.qty));
  const [localRate, setLocalRate] = useState(draft?.rateText ?? item.customUnitPrice ?? String(item.unitPrice));
  const rateDirtyRef = useRef(Boolean(draft?.rateText !== undefined));
  const qtyText = draft?.qtyText !== undefined ? draft.qtyText : localQty;
  const rateText = draft?.rateText !== undefined ? draft.rateText : localRate;
  const qtyCheck = validateRapidQtyInput(qtyText);
  const rateInvalid = canOverridePrice && rateText.trim() !== '' && !isValidPosRateAmount(rateText, item.qty);

  useEffect(() => {
    if (draft?.qtyText === undefined) {
      setLocalQty(String(item.qty));
    }
  }, [item.qty, draft?.qtyText]);
  useEffect(() => {
    if (!rateDirtyRef.current) {
      setLocalRate(item.customUnitPrice ?? String(item.unitPrice));
    }
  }, [item.customUnitPrice, item.unitPrice]);

  function handleQtyChange(raw: string) {
    setLocalQty(raw);
    const next = validateRapidQtyInput(raw);

    if (!next.invalid && next.parsed !== null) {
      onDraftChange?.(item.productId, { qtyText: undefined });
      onSetQty(item.productId, next.parsed);

      return;
    }

    onDraftChange?.(item.productId, { qtyText: raw });
  }

  function handleQtyBlur() {
    if (qtyText.trim() === '0') {
      onDraftChange?.(item.productId, { qtyText: undefined });
      onRemoveItem(item.productId);
    } else if (qtyText.trim() === '') {
      setLocalQty(String(item.qty));
      onDraftChange?.(item.productId, { qtyText: undefined });
    }
  }

  function handleQtyKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (isImeKey(event)) {
      return;
    }

    if (event.key === 'Enter' && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();

      if (qtyText.trim() === '0') {
        onDraftChange?.(item.productId, { qtyText: undefined });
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
    setLocalRate(raw);

    if (raw === '' || (COMPLETE_RAPID_RATE_RE.test(raw) && isValidPosRateAmount(raw, item.qty))) {
      onDraftChange?.(item.productId, { rateText: undefined });
      onSetCustomPrice(item.productId, raw);

      return;
    }

    onDraftChange?.(item.productId, { rateText: raw });
  }

  function commitRate() {
    if (!rateDirtyRef.current) {
      setLocalRate(item.customUnitPrice ?? String(item.unitPrice));
      onDraftChange?.(item.productId, { rateText: undefined });

      return;
    }

    const trimmed = rateText.trim();

    if (trimmed && !isValidPosRateAmount(trimmed, item.qty)) {
      onDraftChange?.(item.productId, { rateText: trimmed });

      return;
    }

    rateDirtyRef.current = false;
    const normalized = normalizeRapidRate(trimmed);

    setLocalRate(normalized ?? String(item.unitPrice));
    onDraftChange?.(item.productId, { rateText: undefined });
    onSetCustomPrice(item.productId, normalized ?? '');
  }

  function handleRateKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (isImeKey(event)) {
      return;
    }

    if (event.key === 'Enter' && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      commitRate();

      if (!rateInvalid) {
        onFocusSearch();
      }

      return;
    }

    if (event.key === 'Tab' && !event.shiftKey && returnToSearchOnTab && !rateInvalid) {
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
    <tr data-pos-rapid-row={item.productId} className="border-b border-[var(--ui-border-base)] transition-colors hover:bg-[var(--ui-bg-base-hover)] [&>td]:align-top">
      <td className="font-mono-num px-3 py-1.5 text-xs leading-7 text-[var(--ui-fg-muted)]">{index + 1}</td>
      <td className="px-2 py-1.5">
        <span className="block truncate text-[13px] leading-7 font-medium text-[var(--ui-fg-base)]" title={item.name}>{item.name}</span>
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
            type="text" inputMode="decimal" aria-invalid={rateInvalid}
            aria-label={t('rapid.rateAria', { name: item.name })} data-pos-line-rate={item.productId} disabled={locked}
            value={rateText} onFocus={(e) => e.currentTarget.select()} onChange={(e) => handleRateChange(e.target.value)}
            onBlur={commitRate} onKeyDown={handleRateKeyDown}
            className={rateInvalid ? `${CELL_INPUT_CLS} ring-rose-500 focus:border-rose-500` : CELL_INPUT_CLS}
          />
        ) : (
          <div className="inline-flex h-7 items-center justify-end gap-1">
            <span className="font-mono-num text-[13px] text-[var(--ui-fg-subtle)]" dir="ltr">{formatDisplayCurrency(item.unitPrice, currencyPrefix)}</span>
            {item.customUnitPrice && (
              <button
                type="button" disabled={locked} onClick={() => onSetCustomPrice(item.productId, '')}
                className="cursor-pointer rounded bg-amber-100 px-1 py-0.5 text-[10px] font-medium text-amber-900 hover:bg-amber-200 dark:bg-amber-500/20 dark:text-amber-200"
              >{t('common:actions.reset')}</button>
            )}
          </div>
        )}
      </td>
      <td className="font-mono-num whitespace-nowrap px-3 py-1.5 text-end text-[13px] leading-7 font-medium text-[var(--ui-fg-base)]" dir="ltr">{formatMinor(lineTotalMinorBigInt, currencyPrefix)}</td>
      <td className="px-2 py-1.5 text-center">
        <button
          type="button" tabIndex={-1} disabled={locked} aria-label={t('cart.removeItem')} data-pos-line-control="remove"
          onClick={() => {
            onRemoveItem(item.productId);
            onFocusSearch();
          }}
          className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-[var(--ui-fg-muted)] transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
        ><X className="size-3.5" /></button>
      </td>
    </tr>
  );
}
