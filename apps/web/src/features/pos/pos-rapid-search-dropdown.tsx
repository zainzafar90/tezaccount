import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import type { SearchProductHit } from '../masters/masters-search.api';

export interface PosRapidSearchDropdownProps {
  open: boolean;
  anchorRef: RefObject<HTMLInputElement | null>;
  catalog: SearchProductHit[];
  cartQtyById: ReadonlyMap<string, number>;
  currencyPrefix: string;
  highlightedIndex: number;
  keyboardNavRef: RefObject<boolean>;
  rowCount: number;
  onHighlight: (idx: number) => void;
  onSelect: (prod: SearchProductHit) => void;
}

interface PopoverRect {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
}

export function PosRapidSearchDropdown({
  open,
  anchorRef,
  catalog,
  cartQtyById,
  currencyPrefix,
  highlightedIndex,
  keyboardNavRef,
  rowCount,
  onHighlight,
  onSelect,
}: PosRapidSearchDropdownProps) {
  const { t } = useTranslation('pos');
  const [rect, setRect] = useState<PopoverRect | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const safeHighlight = catalog.length > 0 ? Math.min(highlightedIndex, catalog.length - 1) : -1;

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
      const el = anchorRef.current;

      if (!el) {
        return;
      }

      const box = el.getBoundingClientRect();
      const spaceBelow = window.innerHeight - box.bottom;
      const openAbove = spaceBelow < 240 && box.top > spaceBelow;
      const width = Math.min(Math.max(box.width, 360), window.innerWidth - 24);
      const left = Math.min(box.left, window.innerWidth - width - 12);

      setRect(
        openAbove
          ? { left, width, bottom: window.innerHeight - box.top + 4 }
          : { left, width, top: box.bottom + 4 }
      );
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
      id="pos-rapid-search-listbox"
      role="listbox"
      data-pos-search-dropdown="true"
      onMouseMove={() => {
        keyboardNavRef.current = false;
      }}
      style={{ position: 'fixed', left: rect.left, width: rect.width, top: rect.top, bottom: rect.bottom }}
      className="z-50 max-h-64 overflow-y-auto overscroll-contain rounded-lg border border-[var(--ui-border-base)] bg-[var(--ui-bg-base)] p-1 shadow-[var(--ui-elevation-flyout)]"
    >
      {catalog.length === 0 ? (
        <div className="px-3 py-4 text-center text-xs text-[var(--ui-fg-muted)]">
          {t('rapid.noMatches')}
        </div>
      ) : (
        catalog.map((prod, idx) => {
          const active = idx === safeHighlight;
          const inCart = cartQtyById.get(prod.id) ?? 0;

          return (
            <button
              key={prod.id}
              id={`pos-rapid-opt-${idx}`}
              ref={(el) => {
                optionRefs.current[idx] = el;
              }}
              type="button"
              role="option"
              aria-selected={active}
              data-pos-option-id={prod.id}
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
              className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-start transition-colors ${
                active ? 'bg-[var(--ui-bg-base-hover)] text-[var(--ui-fg-base)]' : 'text-[var(--ui-fg-base)]'
              }`}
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
        })
      )}
    </div>,
    document.body
  );
}
