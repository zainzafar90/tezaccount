import { useCallback, useRef, type RefObject } from 'react';
import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { PosQuote } from '@tezaccount/shared';
import type { SearchProductHit } from '../masters/masters-search.api';
import type { PosCartLine } from './pos-cart-panel';
import type { PosCatalogKeyboardHandle } from './pos-keyboard-utils';
import { PosRapidEntryRow } from './pos-rapid-entry-row';
import { PosRapidSearchDropdown } from './pos-rapid-search-dropdown';
import type { PendingSearchHandle } from './use-pos-pending-search';
import { usePosRapidSearch } from './use-pos-rapid-search';

export interface PosRapidEntryPanelProps {
  cart: PosCartLine[];
  quoteLines: PosQuote['lines'];
  cartQtyById: ReadonlyMap<string, number>;
  currencyPrefix: string;
  canOverridePrice: boolean;
  locked: boolean;
  isOffline?: boolean;
  searchInputRef: RefObject<HTMLInputElement | null>;
  catalogNavRef?: RefObject<PosCatalogKeyboardHandle | null>;
  saleEpoch: number;
  pendingSearch?: PendingSearchHandle;
  onReserveSeq?: () => number;
  onAdd: (prod: SearchProductHit, qty?: number, saleEpoch?: number, scanSeq?: number) => boolean | void;
  onSetQty: (productId: string, qty: number) => void;
  onSetCustomPrice: (productId: string, priceStr: string) => void;
  onRemoveItem: (productId: string) => void;
  onAdjustLastQty?: (delta: number) => void;
  onPendingEditsChange?: (hasPending: boolean) => void;
}

export function PosRapidEntryPanel(props: PosRapidEntryPanelProps) {
  const {
    cart, quoteLines, cartQtyById, currencyPrefix, canOverridePrice, locked, isOffline = false, searchInputRef, catalogNavRef, saleEpoch,
    pendingSearch, onReserveSeq, onAdd, onSetQty, onSetCustomPrice, onRemoveItem, onAdjustLastQty, onPendingEditsChange,
  } = props;
  const { t } = useTranslation('pos');
  const qtyRefs = useRef<Map<string, HTMLInputElement | null>>(new Map());
  const pendingEditIdsRef = useRef<Set<string>>(new Set());
  const activeRowRef = useRef<HTMLTableRowElement | null>(null);
  const totalUnits = cart.reduce((sum, item) => sum + item.qty, 0);
  const rs = usePosRapidSearch({ searchInputRef, catalogNavRef, qtyRefs, activeRowRef, saleEpoch, isOffline, pendingSearch, onReserveSeq, onAdd, onAdjustLastQty });

  const handlePendingEditChange = useCallback((productId: string, pending: boolean) => {
    if (pending) {
      pendingEditIdsRef.current.add(productId);
    } else {
      pendingEditIdsRef.current.delete(productId);
    }

    onPendingEditsChange?.(pendingEditIdsRef.current.size > 0);
  }, [onPendingEditsChange]);

  const registerQtyRef = (id: string, el: HTMLInputElement | null) => (el ? qtyRefs.current.set(id, el) : qtyRefs.current.delete(id));

  return (
    <section data-pos-rapid-panel="true" className="ui-card flex min-h-0 min-w-0 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 overflow-auto overscroll-contain">
        <table className="w-full min-w-[500px] table-fixed border-collapse text-start">
          <colgroup><col className="w-8" /><col /><col className="w-16" /><col className="w-24" /><col className="w-24" /><col className="w-8" /></colgroup>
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
                key={item.productId} index={idx} item={item} lineTotalMinor={quoteLines[idx]?.lineTotalMinor}
                returnToSearchOnTab={idx === cart.length - 1 || item.productId === rs.lastFocusedId}
                currencyPrefix={currencyPrefix} canOverridePrice={canOverridePrice} locked={locked}
                registerQtyRef={registerQtyRef} onSetQty={onSetQty} onSetCustomPrice={onSetCustomPrice}
                onRemoveItem={onRemoveItem} onFocusSearch={rs.focusSearchInput} onPendingEditChange={handlePendingEditChange}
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
                    data-pos-search="true" disabled={locked} placeholder={t('rapid.searchPlaceholder')} value={rs.search}
                    onClick={() => rs.setDropdownOpen(true)}
                    onFocus={() => {
                      rs.setLastFocusedId(null);
                      rs.setDropdownOpen(true);
                    }}
                    onBlur={() => rs.setDropdownOpen(false)} onKeyDown={rs.handleSearchKeyDown}
                    onChange={(e) => rs.handleSearchChange(e.target.value)}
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
      <PosRapidSearchDropdown open={rs.dropdownOpen} anchorRef={searchInputRef} catalog={rs.catalog} cartQtyById={cartQtyById} currencyPrefix={currencyPrefix} highlightedIndex={rs.highlightedIndex} keyboardNavRef={rs.keyboardNavRef} rowCount={cart.length} onHighlight={rs.setHighlightedIndex} onSelect={(prod) => rs.commitProduct(prod, rs.parsed.qty)} />
    </section>
  );
}
