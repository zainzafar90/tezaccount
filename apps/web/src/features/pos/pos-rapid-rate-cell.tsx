import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import { COMPLETE_RAPID_RATE_RE, isValidPosRateAmount, normalizeRapidRate, RAPID_DECIMAL_RE, type PosLineDraft } from './pos-cart-lines';
import type { PosCartLine } from './pos-cart-types';

export const isImeKey = (e: KeyboardEvent<HTMLInputElement>) => Boolean(e.nativeEvent.isComposing || e.keyCode === 229 || e.nativeEvent.keyCode === 229);
export const CELL_INPUT_CLS = 'font-mono-num h-7 w-full rounded-md border border-transparent bg-[var(--ui-bg-field)] px-2 text-end text-[13px] text-[var(--ui-fg-base)] outline-none ring-1 ring-[var(--ui-border-base)] transition hover:bg-[var(--ui-bg-field-hover)] focus:border-[var(--ui-accent-border)] focus:bg-[var(--ui-bg-base)] focus:ring-0 focus:shadow-[var(--ui-shadow-focus)] disabled:opacity-50';

export function cellInputCls(invalid: boolean) {
  return invalid ? `${CELL_INPUT_CLS} ring-rose-500 focus:border-rose-500` : CELL_INPUT_CLS;
}

export interface PosRapidRateCellProps {
  item: PosCartLine; draftRateText?: string; currencyPrefix: string; canOverridePrice: boolean; locked: boolean;
  returnToSearchOnTab: boolean; onSetCustomPrice: (productId: string, priceStr: string) => void; onFocusSearch: () => void;
  onDraftChange?: (productId: string, patch: Partial<PosLineDraft>) => void;
}

export function PosRapidRateCell({
  item, draftRateText, currencyPrefix, canOverridePrice, locked, returnToSearchOnTab, onSetCustomPrice, onFocusSearch, onDraftChange,
}: PosRapidRateCellProps) {
  const { t } = useTranslation(['pos', 'common']);
  const [localRate, setLocalRate] = useState(draftRateText ?? item.customUnitPrice ?? String(item.unitPrice));
  const rateDirtyRef = useRef(draftRateText !== undefined);
  const rateText = draftRateText !== undefined ? draftRateText : localRate;
  const rateInvalid = canOverridePrice && rateText.trim() !== '' && !isValidPosRateAmount(rateText, item.qty);

  useEffect(() => {
    if (!rateDirtyRef.current) {
      setLocalRate(item.customUnitPrice ?? String(item.unitPrice));
    }
  }, [item.customUnitPrice, item.unitPrice]);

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

  return (
    <td className="px-2 py-1.5 text-end">
      {canOverridePrice ? (
        <input
          type="text" inputMode="decimal" aria-invalid={rateInvalid}
          aria-label={t('rapid.rateAria', { name: item.name })} data-pos-line-rate={item.productId} disabled={locked}
          value={rateText} onFocus={(e) => e.currentTarget.select()} onChange={(e) => handleRateChange(e.target.value)}
          onBlur={commitRate} onKeyDown={handleRateKeyDown}
          className={cellInputCls(rateInvalid)}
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
  );
}
