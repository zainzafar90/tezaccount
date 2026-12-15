import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import type { SearchProductHit } from '../masters/masters-search.api';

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

        return (
          <li key={prod.id}>
            <button
              type="button" data-pos-handheld-item={prod.id} onClick={() => onPick(prod)}
              className="flex min-h-14 w-full cursor-pointer items-center gap-3 px-3.5 py-2.5 text-start active:bg-emerald-500/10"
            >
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 break-words text-sm font-semibold text-zinc-950 dark:text-white">{prod.name}</span>
                <span className="mt-0.5 block truncate text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="font-mono-num">{prod.code}</span>
                  <span> · {t('pos:page.inStock', { stock: prod.stockOnHand })}</span>
                  {inCart > 0 && <span className="font-semibold text-emerald-700 dark:text-emerald-400"> · ×{inCart}</span>}
                </span>
              </span>
              <span className="font-mono-num shrink-0 whitespace-nowrap text-sm font-bold text-emerald-600 dark:text-emerald-400" dir="ltr">
                {formatDisplayCurrency(prod.salePrice, currencyPrefix)}
              </span>
              <span aria-hidden="true" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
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

        return (
          <button
            key={prod.id} id={`pos-rapid-opt-${idx}`} type="button" role="option" aria-selected={active} data-pos-option-id={prod.id}
            ref={(el) => {
              optionRefs.current[idx] = el;
            }}
            onMouseDown={(e) => {
              if (e.button === 0) {
                e.preventDefault();
              }
            }}
            onClick={(e) => {
              if (e.button === 0) {
                onSelect(prod);
              }
            }}
            onMouseEnter={() => {
              if (!keyboardNavRef.current) {
                onHighlight(idx);
              }
            }}
            className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-start text-[var(--ui-fg-base)] transition-colors ${active ? 'bg-[var(--ui-bg-base-hover)]' : ''}`}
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
                {prod.code} · {prod.productType === 'service' ? t('rapid.service') : t('page.inStock', { stock: prod.stockOnHand })}
              </div>
            </div>
            <span className="font-mono-num shrink-0 text-xs font-semibold text-[var(--ui-accent-text)]" dir="ltr">
              {formatDisplayCurrency(prod.salePrice, currencyPrefix)}
            </span>
          </button>
        );
      })}
    </div>,
    document.body
  );
}
