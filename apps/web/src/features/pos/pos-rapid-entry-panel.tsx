import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { PosQuote } from '@tezaccount/shared';
import { useDebouncedValue } from '../../app/use-debounced-value';
import { useMastersSearch, type SearchProductHit } from '../masters/masters-search.api';
import type { PosCartLine } from './pos-cart-panel';
import { parsePosSearchQuery, type PosCatalogKeyboardHandle } from './pos-keyboard-utils';
import { resolvePosSearchHit } from './pos-product-search';
import { PosRapidEntryRow } from './pos-rapid-entry-row';
import { PosRapidSearchDropdown } from './pos-rapid-search-dropdown';

export interface PosRapidEntryPanelProps {
  cart: PosCartLine[];
  quoteLines: PosQuote['lines'];
  cartQtyById: ReadonlyMap<string, number>;
  currencyPrefix: string;
  canOverridePrice: boolean;
  locked: boolean;
  searchInputRef: RefObject<HTMLInputElement | null>;
  catalogNavRef?: RefObject<PosCatalogKeyboardHandle | null>;
  saleEpoch: number;
  onAdd: (prod: SearchProductHit, qty?: number, saleEpoch?: number) => void;
  onSetQty: (productId: string, qty: number) => void;
  onSetCustomPrice: (productId: string, priceStr: string) => void;
  onRemoveItem: (productId: string) => void;
  onAdjustLastQty?: (delta: number) => void;
  onPendingEditsChange?: (hasPending: boolean) => void;
}

const RAPID_PAGE_SIZE = 16;

export function PosRapidEntryPanel(props: PosRapidEntryPanelProps) {
  const {
    cart, quoteLines, cartQtyById, currencyPrefix, canOverridePrice, locked, searchInputRef, catalogNavRef, saleEpoch,
    onAdd, onSetQty, onSetCustomPrice, onRemoveItem, onAdjustLastQty, onPendingEditsChange,
  } = props;
  const { t } = useTranslation('pos');
  const [search, setSearch] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const qtyRefs = useRef<Map<string, HTMLInputElement | null>>(new Map());
  const pendingEditIdsRef = useRef<Set<string>>(new Set());
  const keyboardNavRef = useRef(false);
  const activeRowRef = useRef<HTMLTableRowElement | null>(null);
  const parsed = parsePosSearchQuery(search);
  const debouncedTerm = useDebouncedValue(parsed.term, 120);
  const searchQuery = useMastersSearch<SearchProductHit>('products', debouncedTerm, true, RAPID_PAGE_SIZE, { posSellable: true }, 0);
  const queryMatches = !searchQuery.isPlaceholderData
    && (searchQuery.data?.query.trim().toLowerCase() ?? '') === parsed.term.trim().toLowerCase();
  const catalog = queryMatches ? (searchQuery.data?.items ?? []) : [];
  const totalUnits = cart.reduce((sum, item) => sum + item.qty, 0);
  const activeOptionId = dropdownOpen && catalog.length > 0 ? `pos-rapid-opt-${Math.min(highlightedIndex, catalog.length - 1)}` : undefined;

  useEffect(() => setHighlightedIndex(0), [debouncedTerm]);
  useEffect(() => searchInputRef.current?.focus(), [searchInputRef]);

  const handlePendingEditChange = useCallback((productId: string, pending: boolean) => {
    if (pending) {
      pendingEditIdsRef.current.add(productId);
    } else {
      pendingEditIdsRef.current.delete(productId);
    }

    onPendingEditsChange?.(pendingEditIdsRef.current.size > 0);
  }, [onPendingEditsChange]);

  function focusSearchInput() {
    searchInputRef.current?.focus();
    setDropdownOpen(true);
    activeRowRef.current?.scrollIntoView({ block: 'nearest' });
  }

  const registerQtyRef = (id: string, el: HTMLInputElement | null) => (el ? qtyRefs.current.set(id, el) : qtyRefs.current.delete(id));

  function stepHighlight(delta: number) {
    if (catalog.length === 0) {
      return;
    }

    keyboardNavRef.current = true;
    setDropdownOpen(true);
    setHighlightedIndex((idx) => (idx + delta + catalog.length) % catalog.length);
  }

  function commitProduct(prod: SearchProductHit, qty: number, epoch = saleEpoch) {
    onAdd(prod, qty, epoch);
    setSearch('');
    setHighlightedIndex(0);

    if (qty > 1) {
      globalThis.requestAnimationFrame(focusSearchInput);

      return;
    }

    setDropdownOpen(false);
    globalThis.requestAnimationFrame(() => {
      const qtyEl = qtyRefs.current.get(prod.id);

      if (qtyEl) {
        qtyEl.focus();
        qtyEl.select();
      } else {
        focusSearchInput();
      }
    });
  }

  async function submitSearchAdd() {
    const epoch = saleEpoch;
    const hit = await resolvePosSearchHit(catalog, parsed.term, debouncedTerm, [], highlightedIndex, !queryMatches);

    if (hit) {
      commitProduct(hit.product, parsed.qty, epoch);
    }
  }

  if (catalogNavRef) {
    catalogNavRef.current = {
      move: (dir) => {
        stepHighlight(dir === 'up' || dir === 'left' ? -1 : 1);
        searchInputRef.current?.focus({ preventScroll: true });
      },
      addHighlighted: () => void submitSearchAdd(),
      typeChar: (ch) => {
        searchInputRef.current?.focus({ preventScroll: true });
        setDropdownOpen(true);
        setSearch((prev) => prev + ch);
      },
      hasSearchText: () => search.length > 0,
    };
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape' && (search || dropdownOpen)) {
      event.preventDefault();

      if (search) {
        setSearch('');
        setHighlightedIndex(0);
      } else {
        setDropdownOpen(false);
      }

      return;
    }

    if (!search && (event.key === '+' || event.key === '=' || event.key === '-')) {
      event.preventDefault();
      onAdjustLastQty?.(event.key === '-' ? -1 : 1);

      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      stepHighlight(event.key === 'ArrowDown' ? 1 : -1);

      return;
    }

    if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      void submitSearchAdd();
    }
  }

  return (
    <section data-pos-rapid-panel="true" className="ui-card flex min-h-0 min-w-0 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <table className="w-full table-fixed border-collapse text-start">
          <colgroup><col className="w-10" /><col /><col className="w-20" /><col className="w-28" /><col className="w-28" /><col className="w-10" /></colgroup>
          <thead className="sticky top-0 z-10 border-b border-[var(--ui-border-base)] bg-[var(--ui-bg-subtle)] text-xs font-medium text-[var(--ui-fg-subtle)]">
            <tr>
              <th className="px-3 py-2 text-start">#</th><th className="px-2 py-2 text-start">{t('rapid.product')}</th>
              <th className="px-2 py-2 text-end">{t('rapid.qty')}</th><th className="px-2 py-2 text-end">{t('rapid.rate')}</th>
              <th className="px-3 py-2 text-end">{t('rapid.total')}</th><th className="px-2 py-2" />
            </tr>
          </thead>
          <tbody>
            {cart.map((item, idx) => (
              <PosRapidEntryRow key={item.productId} index={idx} item={item} lineTotalMinor={quoteLines[idx]?.lineTotalMinor} isLastRow={idx === cart.length - 1} currencyPrefix={currencyPrefix} canOverridePrice={canOverridePrice} locked={locked} registerQtyRef={registerQtyRef} onSetQty={onSetQty} onSetCustomPrice={onSetCustomPrice} onRemoveItem={onRemoveItem} onFocusSearch={focusSearchInput} onPendingEditChange={handlePendingEditChange} />
            ))}
            <tr ref={activeRowRef} data-pos-entry-row="true" className="bg-[var(--ui-bg-subtle)]/50">
              <td className="font-mono-num px-3 py-2 text-xs font-medium text-[var(--ui-accent-text)]">{cart.length + 1}</td>
              <td colSpan={4} className="px-2 py-1.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 start-2.5 size-3.5 -translate-y-1/2 text-[var(--ui-fg-muted)]" />
                  <input
                    ref={searchInputRef} type="text" role="combobox" aria-expanded={dropdownOpen} aria-autocomplete="list"
                    aria-controls="pos-rapid-search-listbox" aria-activedescendant={activeOptionId} autoComplete="off"
                    data-pos-search="true" disabled={locked} placeholder={t('rapid.searchPlaceholder')} value={search}
                    onFocus={() => setDropdownOpen(true)} onBlur={() => setDropdownOpen(false)} onKeyDown={handleSearchKeyDown}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setDropdownOpen(true);
                    }}
                    className={`h-8 w-full rounded-md border border-[var(--ui-border-strong)] bg-[var(--ui-bg-base)] ps-8 text-[13px] text-[var(--ui-fg-base)] outline-none placeholder:text-[var(--ui-fg-muted)] focus:border-[var(--ui-accent-border)] focus:shadow-[var(--ui-shadow-focus)] disabled:opacity-50 ${parsed.qty > 1 ? 'pe-12' : 'pe-2.5'}`}
                  />
                  {parsed.qty > 1 && <span className="font-mono-num pointer-events-none absolute top-1/2 end-2 -translate-y-1/2 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">×{parsed.qty}</span>}
                </div>
              </td>
              <td className="px-2 py-1.5" />
            </tr>
          </tbody>
        </table>
      </div>
      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--ui-border-base)] bg-[var(--ui-bg-subtle)] px-3.5 py-2 text-[11px] text-[var(--ui-fg-muted)]">
        <span className="font-mono-num font-medium text-[var(--ui-fg-subtle)]">{t('rapid.itemsSummary', { count: cart.length, units: totalUnits })}</span>
        <span className="hidden truncate sm:inline">{t('rapid.hint')}</span>
      </div>
      <PosRapidSearchDropdown open={dropdownOpen} anchorRef={searchInputRef} catalog={catalog} cartQtyById={cartQtyById} currencyPrefix={currencyPrefix} highlightedIndex={highlightedIndex} keyboardNavRef={keyboardNavRef} rowCount={cart.length} onHighlight={setHighlightedIndex} onSelect={(prod) => commitProduct(prod, parsed.qty)} />
    </section>
  );
}
