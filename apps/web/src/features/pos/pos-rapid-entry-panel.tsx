import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatMinor, minorStringToBigInt, toMinor, type PosQuote } from '@tezaccount/shared';
import type { SearchProductHit } from '../masters/masters-search.api';
import { MAX_POS_LINE_QTY, validateRapidQtyInput, type PosCartLine, type PosLineDraft } from './pos-cart-lines';
import { isImeKey, isPlainEnter, type PosCatalogKeyboardHandle } from './pos-keyboard-utils';
import { cellInputCls, PosRapidRateCell } from './pos-rapid-rate-cell';
import { PosRapidSearchDropdown } from './pos-search-results';
import type { PendingSearchHandle } from './use-pos-pending-search';
import { usePosRapidSearch } from './use-pos-rapid-search';

export interface PosRapidEntryPanelProps {
  cart: PosCartLine[]; quoteLines: PosQuote['lines']; cartQtyById: ReadonlyMap<string, number>; reservedById?: ReadonlyMap<string, number>;
  currencyPrefix: string; canOverridePrice: boolean; locked: boolean; isOffline?: boolean;
  searchInputRef: RefObject<HTMLInputElement | null>; catalogNavRef?: RefObject<PosCatalogKeyboardHandle | null>;
  saleEpoch: number; pendingSearch?: PendingSearchHandle; onReserveSeq?: () => number;
  onAdd: (prod: SearchProductHit, qty?: number, saleEpoch?: number, scanSeq?: number) => boolean | void;
  onSetQty: (productId: string, qty: number) => boolean | void; onSetCustomPrice: (productId: string, priceStr: string) => void;
  onRemoveItem: (productId: string) => void; onAdjustLastQty?: (delta: number) => void;
  lineDrafts?: Readonly<Record<string, PosLineDraft>>; onLineDraftChange?: (productId: string, patch: Partial<PosLineDraft>) => void;
}

export interface PosRapidEntryRowProps extends Pick<PosRapidEntryPanelProps, 'currencyPrefix' | 'canOverridePrice' | 'locked' | 'onSetQty' | 'onSetCustomPrice' | 'onRemoveItem'> {
  index: number; item: PosCartLine; lineTotalMinor?: string; draft?: PosLineDraft; returnToSearchOnTab: boolean;
  registerQtyRef: (productId: string, el: HTMLInputElement | null) => void; onFocusSearch: () => void; onDraftChange?: (productId: string, patch: Partial<PosLineDraft>) => void;
}

export function PosRapidEntryRow(props: PosRapidEntryRowProps) {
  const { index, item, draft, returnToSearchOnTab, currencyPrefix, canOverridePrice, locked, onRemoveItem, onFocusSearch, onDraftChange } = props;
  const { t } = useTranslation(['pos', 'common']);
  const [localQty, setLocalQty] = useState(draft?.qtyText ?? String(item.qty));
  const qtyText = draft?.qtyText !== undefined ? draft.qtyText : localQty;
  const qtyCheck = validateRapidQtyInput(qtyText);
  const unitMinor = item.unitPriceMinor !== undefined ? minorStringToBigInt(item.unitPriceMinor) : toMinor(item.unitPrice);
  const lineTotalMinor = props.lineTotalMinor !== undefined ? minorStringToBigInt(props.lineTotalMinor) : unitMinor * BigInt(item.qty);
  const qtyErrorText = t(qtyCheck.tooLarge ? 'page.toast.maxQtyExceeded' : 'rapid.qtyWholeError', { max: MAX_POS_LINE_QTY.toLocaleString() });

  useEffect(() => {
    if (draft?.qtyText === undefined) {
      setLocalQty(String(item.qty));
    }
  }, [item.qty, draft?.qtyText]);

  function removeLine() {
    onDraftChange?.(item.productId, { qtyText: undefined });
    onRemoveItem(item.productId);
  }

  function handleQtyChange(raw: string) {
    setLocalQty(raw);
    const next = validateRapidQtyInput(raw);

    if (!next.invalid && next.parsed !== null) {
      onDraftChange?.(item.productId, { qtyText: undefined });

      if (props.onSetQty(item.productId, next.parsed) === false) {
        setLocalQty(String(item.qty));
      }

      return;
    }

    onDraftChange?.(item.productId, { qtyText: raw });
  }

  function handleQtyBlur() {
    if (qtyText.trim() === '0') {
      removeLine();
    } else if (!qtyText.trim()) {
      setLocalQty(String(item.qty));
      onDraftChange?.(item.productId, { qtyText: undefined });
    }
  }

  function handleQtyKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (isImeKey(event)) {
      return;
    }

    if (isPlainEnter(event)) {
      event.preventDefault();

      if (qtyText.trim() === '0') {
        removeLine();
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

  return (
    <tr data-pos-rapid-row={item.productId} className="border-b border-[var(--ui-border-base)] transition-colors hover:bg-[var(--ui-bg-base-hover)] [&>td]:align-top">
      <td className="font-mono-num px-3 py-1.5 text-xs leading-7 text-[var(--ui-fg-muted)]">{index + 1}</td>
      <td className="px-2 py-1.5">
        <span className="block truncate text-[13px] leading-7 font-medium text-[var(--ui-fg-base)]" title={item.name}>{item.name}</span>
        {qtyCheck.invalid && <p role="alert" className="mt-0.5 text-[11px] font-medium text-rose-600 dark:text-rose-400">{qtyErrorText}</p>}
      </td>
      <td className="px-2 py-1.5">
        <input
          ref={(el) => props.registerQtyRef(item.productId, el)} type="text" inputMode="numeric" aria-invalid={qtyCheck.invalid}
          aria-label={t('rapid.qtyAria', { name: item.name })} data-pos-line-qty={item.productId} disabled={locked}
          value={qtyText} onFocus={(e) => e.currentTarget.select()} onChange={(e) => handleQtyChange(e.target.value)}
          onBlur={handleQtyBlur} onKeyDown={handleQtyKeyDown} className={cellInputCls(qtyCheck.invalid)}
        />
      </td>
      <PosRapidRateCell
        item={item} draftRateText={draft?.rateText} currencyPrefix={currencyPrefix} canOverridePrice={canOverridePrice} locked={locked}
        returnToSearchOnTab={returnToSearchOnTab} onSetCustomPrice={props.onSetCustomPrice} onFocusSearch={onFocusSearch} onDraftChange={onDraftChange}
      />
      <td className="font-mono-num whitespace-nowrap px-3 py-1.5 text-end text-[13px] leading-7 font-medium text-[var(--ui-fg-base)]" dir="ltr">{formatMinor(lineTotalMinor, currencyPrefix)}</td>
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

export function PosRapidEntryPanel(props: PosRapidEntryPanelProps) {
  const { cart, cartQtyById, currencyPrefix, locked, searchInputRef, lineDrafts } = props;
  const { t } = useTranslation('pos');
  const qtyRefs = useRef<Map<string, HTMLInputElement | null>>(new Map());
  const activeRowRef = useRef<HTMLTableRowElement | null>(null);
  const totalUnits = cart.reduce((sum, item) => sum + item.qty, 0);
  const rs = usePosRapidSearch({ ...props, qtyRefs, activeRowRef });
  const registerQtyRef = (id: string, el: HTMLInputElement | null) => (el ? qtyRefs.current.set(id, el) : qtyRefs.current.delete(id));

  return (
    <section data-pos-rapid-panel="true" className="ui-card flex min-h-0 min-w-0 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 overflow-auto overscroll-contain">
        <table className="w-full min-w-[500px] table-fixed border-collapse text-start">
          <colgroup><col className="w-8" /><col /><col className="w-16" /><col className="w-24" /><col className="w-32" /><col className="w-8" /></colgroup>
          <thead className="sticky top-0 z-10 border-b border-[var(--ui-border-base)] bg-[var(--ui-bg-subtle)] text-xs font-medium text-[var(--ui-fg-subtle)]">
            <tr>
              <th className="px-2.5 py-2 text-start">#</th><th className="px-2 py-2 text-start">{t('rapid.product')}</th>
              <th className="px-2 py-2 text-end">{t('rapid.qty')}</th><th className="px-2 py-2 text-end">{t('rapid.rate')}</th>
              <th className="px-2.5 py-2 text-end">{t('rapid.total')}</th><th className="px-1.5 py-2" />
            </tr>
          </thead>
          <tbody>
            {cart.map((item, idx) => (
              <PosRapidEntryRow
                key={item.productId} index={idx} item={item} lineTotalMinor={props.quoteLines[idx]?.lineTotalMinor} draft={lineDrafts?.[item.productId]}
                returnToSearchOnTab={idx === cart.length - 1 || item.productId === rs.lastFocusedId}
                currencyPrefix={currencyPrefix} canOverridePrice={props.canOverridePrice} locked={locked}
                registerQtyRef={registerQtyRef} onSetQty={props.onSetQty} onSetCustomPrice={props.onSetCustomPrice}
                onRemoveItem={props.onRemoveItem} onFocusSearch={rs.focusSearchInput} onDraftChange={props.onLineDraftChange}
              />
            ))}
            <tr ref={activeRowRef} data-pos-entry-row="true" className="bg-[var(--ui-bg-subtle)]/50">
              <td className="font-mono-num px-2.5 py-2 text-xs font-medium text-[var(--ui-accent-text)]">{cart.length + 1}</td>
              <td colSpan={4} className="px-2 py-1.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 start-2.5 size-3.5 -translate-y-1/2 text-[var(--ui-fg-muted)]" />
                  <input
                    ref={searchInputRef} type="text" role="combobox" aria-expanded={rs.dropdownOpen} aria-autocomplete="list"
                    aria-controls="pos-rapid-search-listbox" aria-activedescendant={rs.activeOptionId} autoComplete="off"
                    data-pos-search="true" disabled={locked} placeholder={t('rapid.searchPlaceholder')} value={rs.search} onClick={() => rs.setDropdownOpen(true)}
                    onFocus={() => {
                      rs.setLastFocusedId(null);
                      rs.setDropdownOpen(true);
                    }}
                    onBlur={() => rs.setDropdownOpen(false)} onKeyDown={rs.handleSearchKeyDown} onChange={(e) => rs.handleSearchChange(e.target.value)}
                    className={`h-8 w-full rounded-md border border-[var(--ui-border-strong)] bg-[var(--ui-bg-base)] ps-8 text-[13px] text-[var(--ui-fg-base)] outline-none placeholder:text-[var(--ui-fg-muted)] focus:border-[var(--ui-accent-border)] focus:shadow-[var(--ui-shadow-focus)] disabled:opacity-50 ${rs.parsed.qty > 1 ? 'pe-12' : 'pe-2.5'}`}
                  />
                  {rs.parsed.qty > 1 && <span className="font-mono-num pointer-events-none absolute top-1/2 end-2 -translate-y-1/2 rounded bg-emerald-700 px-1.5 py-0.5 text-[10px] font-semibold text-white">×{rs.parsed.qty}</span>}
                </div>
              </td>
              <td className="px-1.5 py-1.5" />
            </tr>
          </tbody>
        </table>
      </div>
      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--ui-border-base)] bg-[var(--ui-bg-subtle)] px-3.5 py-2 text-[11px] text-[var(--ui-fg-muted)]">
        <span className="font-mono-num font-medium text-[var(--ui-fg-subtle)]">{t('rapid.itemsSummary', { count: cart.length, units: totalUnits })}</span>
        <span className="hidden truncate sm:inline">{t('rapid.hint')}</span>
      </div>
      <PosRapidSearchDropdown
        open={rs.dropdownOpen} anchorRef={searchInputRef} catalog={rs.catalog} cartQtyById={cartQtyById} currencyPrefix={currencyPrefix}
        highlightedIndex={rs.highlightedIndex} keyboardNavRef={rs.keyboardNavRef} rowCount={cart.length}
        onHighlight={rs.setHighlightedIndex} onSelect={(prod) => rs.commitProduct(prod, rs.parsed.qty)}
      />
    </section>
  );
}
