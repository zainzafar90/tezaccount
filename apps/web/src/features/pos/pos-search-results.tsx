import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import type { SearchProductHit } from '../masters/masters-search.api';
import { isPosOutOfStock } from './pos-stock';

export interface PosHandheldResultsProps {
  items: SearchProductHit[]; query: string; isSearching: boolean;
  cartQtyById: ReadonlyMap<string, number>; currencyPrefix: string;
  onPick: (prod: SearchProductHit) => void;
}

export interface PosRapidSearchDropdownProps {
  open: boolean; anchorRef: RefObject<HTMLInputElement | null>; catalog: SearchProductHit[];
  cartQtyById: ReadonlyMap<string, number>; currencyPrefix: string; highlightedIndex: number;
  keyboardNavRef: RefObject<boolean>; rowCount: number;
  onHighlight: (idx: number) => void;
  onSelect: (prod: SearchProductHit) => void;
}

type PopoverRect = { left: number; width: number; top?: number; bottom?: number };

function anchorRect(el: HTMLElement): PopoverRect {
  const box = el.getBoundingClientRect();
  const spaceBelow = window.innerHeight - box.bottom;
  const width = Math.min(Math.max(box.width, 360), window.innerWidth - 24);
  const left = Math.min(box.left, window.innerWidth - width - 12);

  return spaceBelow < 240 && box.top > spaceBelow ? { left, width, bottom: window.innerHeight - box.top + 4 } : { left, width, top: box.bottom + 4 };
}

function stockBadge(prod: SearchProductHit, labels: { service: string; outOfStock: string; inStock: string }) {
  if (prod.productType === 'service') {
    return { label: labels.service, outOfStock: false };
  }

  const outOfStock = isPosOutOfStock(prod);

  return { label: outOfStock ? labels.outOfStock : labels.inStock, outOfStock };
}

export function PosHandheldResults({ items, query, isSearching, cartQtyById, currencyPrefix, onPick }: PosHandheldResultsProps) {
  const { t } = useTranslation(['pos', 'common', 'ui']);

  if (items.length === 0) {
    return (
      <p data-pos-handheld-empty="true" className="px-1 py-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
        {isSearching ? t('common:states.searching') : t('ui:combobox.noMatches', { query })}
      </p>
    );
  }

  return (
    <ul data-pos-handheld-results="true" className="divide-y divide-zinc-950/5 overflow-hidden ui-card dark:divide-white/5">
      {items.map((prod) => {
        const inCart = cartQtyById.get(prod.id) ?? 0;
        const { label, outOfStock } = stockBadge(prod, {
          service: t('pos:rapid.service'),
          outOfStock: t('pos:page.outOfStock'),
          inStock: t('pos:page.inStock', { stock: prod.stockOnHand }),
        });

        return (
          <li key={prod.id}>
            <button
              type="button" disabled={outOfStock} data-pos-handheld-item={prod.id} data-pos-out-of-stock={outOfStock ? '1' : '0'}
              onClick={() => !outOfStock && onPick(prod)}
              className={`flex min-h-14 w-full items-center gap-3 px-3.5 py-2.5 text-start ${outOfStock ? 'cursor-not-allowed opacity-60' : 'cursor-pointer active:bg-emerald-500/10'}`}
            >
              <span className="min-w-0 flex-1">
                <span className={`line-clamp-2 break-words text-sm font-semibold ${outOfStock ? 'text-zinc-500 dark:text-zinc-400' : 'text-zinc-950 dark:text-white'}`}>{prod.name}</span>
                <span className="mt-0.5 block truncate text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="font-mono-num">{prod.code}</span>
                  <span className={outOfStock ? 'font-semibold text-rose-600 dark:text-rose-400' : undefined}> · {label}</span>
                  {inCart > 0 && <span className="font-semibold text-emerald-700 dark:text-emerald-400"> · ×{inCart}</span>}
                </span>
              </span>
              <span className={`font-mono-num shrink-0 whitespace-nowrap text-sm font-bold ${outOfStock ? 'text-zinc-400 dark:text-zinc-500' : 'text-emerald-600 dark:text-emerald-400'}`} dir="ltr">
                {formatDisplayCurrency(prod.salePrice, currencyPrefix)}
              </span>
              <span aria-hidden="true" className={`inline-flex size-8 shrink-0 items-center justify-center rounded-full ${outOfStock ? 'border border-zinc-200 bg-zinc-100 text-zinc-300 dark:border-white/10 dark:bg-white/5 dark:text-zinc-600' : 'bg-emerald-600 text-white'}`}>
                <Plus className="size-4" />
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function PosRapidSearchDropdown(props: PosRapidSearchDropdownProps) {
  const { open, anchorRef, catalog, cartQtyById, currencyPrefix, keyboardNavRef, rowCount, onHighlight, onSelect } = props;
  const { t } = useTranslation('pos');
  const [rect, setRect] = useState<PopoverRect | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const safeHighlight = catalog.length > 0 ? Math.min(props.highlightedIndex, catalog.length - 1) : -1;

  useEffect(() => {
    if (open && safeHighlight >= 0) {
      optionRefs.current[safeHighlight]?.scrollIntoView({ block: 'nearest' });
    }
  }, [open, safeHighlight, catalog.length]);

  useLayoutEffect(() => {
    if (!open) {
      return;
    }

    function updatePosition() {
      if (anchorRef.current) {
        setRect(anchorRect(anchorRef.current));
      }
    }

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);

    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, rowCount, anchorRef]);

  if (!open || !rect) {
    return null;
  }

  return createPortal(
    <div
      id="pos-rapid-search-listbox" role="listbox" data-pos-search-dropdown="true"
      onMouseMove={() => {
        keyboardNavRef.current = false;
      }}
      style={{ position: 'fixed', left: rect.left, width: rect.width, top: rect.top, bottom: rect.bottom }}
      className="z-50 max-h-64 overflow-y-auto overscroll-contain rounded-lg border border-[var(--ui-border-base)] bg-[var(--ui-bg-base)] p-1 shadow-[var(--ui-elevation-flyout)]"
    >
      {catalog.length === 0 && <div className="px-3 py-4 text-center text-xs text-[var(--ui-fg-muted)]">{t('rapid.noMatches')}</div>}
      {catalog.map((prod, idx) => {
        const active = idx === safeHighlight;
        const inCart = cartQtyById.get(prod.id) ?? 0;
        const { label, outOfStock } = stockBadge(prod, {
          service: t('rapid.service'),
          outOfStock: t('page.outOfStock'),
          inStock: t('page.inStock', { stock: prod.stockOnHand }),
        });

        return (
          <button
            key={prod.id} id={`pos-rapid-opt-${idx}`} type="button" role="option" aria-selected={active} aria-disabled={outOfStock}
            disabled={outOfStock} data-pos-option-id={prod.id} data-pos-out-of-stock={outOfStock ? '1' : '0'}
            ref={(el) => {
              optionRefs.current[idx] = el;
            }}
            onMouseDown={(e) => {
              if (e.button === 0) {
                e.preventDefault();
              }
            }}
            onClick={(e) => {
              if (!outOfStock && e.button === 0) {
                onSelect(prod);
              }
            }}
            onMouseEnter={() => {
              if (!keyboardNavRef.current) {
                onHighlight(idx);
              }
            }}
            className={`flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-start text-[var(--ui-fg-base)] transition-colors ${outOfStock ? 'cursor-not-allowed opacity-55' : 'cursor-pointer'} ${active && !outOfStock ? 'bg-[var(--ui-bg-base-hover)]' : ''}`}
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-[13px] font-medium">{prod.name}</span>
                {inCart > 0 && (
                  <span className="font-mono-num shrink-0 rounded bg-emerald-600/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                    ×{inCart}
                  </span>
                )}
              </div>
              <div className="font-mono-num truncate text-[11px] text-[var(--ui-fg-muted)]">
                {prod.code} · <span className={outOfStock ? 'font-semibold text-rose-600 dark:text-rose-400' : undefined}>{label}</span>
              </div>
            </div>
            <span className={`font-mono-num shrink-0 text-xs font-semibold ${outOfStock ? 'text-zinc-400 dark:text-zinc-500' : 'text-[var(--ui-accent-text)]'}`} dir="ltr">
              {formatDisplayCurrency(prod.salePrice, currencyPrefix)}
            </span>
          </button>
        );
      })}
    </div>,
    document.body
  );
}
