import { useEffect, useRef, useState, type RefObject } from 'react';
import { Check, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import type { SearchProductHit } from '../masters/masters-search.api';
import { isPosOutOfStock } from './pos-stock';

export interface PosCatalogGridProps {
  catalog: SearchProductHit[]; cartQtyById: ReadonlyMap<string, number>; currencyPrefix: string; highlightedIndex?: number;
  externalFlash?: { id: string; seq: number } | null; gridRef?: RefObject<HTMLDivElement | null>;
  onAdd: (prod: SearchProductHit) => void;
}

const TAP_FLASH_MS = 280;
const BADGE_CLS = 'inline-flex size-6 shrink-0 items-center justify-center rounded-full transition-colors duration-150';

function withId(prev: ReadonlySet<string>, id: string, present: boolean): ReadonlySet<string> {
  if (prev.has(id) === present) {
    return prev;
  }

  const next = new Set(prev);

  if (present) {
    next.add(id);
  } else {
    next.delete(id);
  }

  return next;
}

export function PosCatalogGrid({ catalog, cartQtyById, currencyPrefix, highlightedIndex = -1, externalFlash = null, gridRef, onAdd }: PosCatalogGridProps) {
  const { t } = useTranslation('pos');
  const [flashingIds, setFlashingIds] = useState<ReadonlySet<string>>(() => new Set());
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const cardRefs = useRef<Map<number, HTMLButtonElement | null>>(new Map());

  const triggerFlash = (prodId: string) => {
    const existing = timersRef.current.get(prodId);

    if (existing) {
      clearTimeout(existing);
    }

    setFlashingIds((prev) => withId(prev, prodId, true));
    timersRef.current.set(prodId, setTimeout(() => {
      timersRef.current.delete(prodId);
      setFlashingIds((prev) => withId(prev, prodId, false));
    }, TAP_FLASH_MS));
  };

  useEffect(() => {
    const timers = timersRef.current;

    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }

      timers.clear();
    };
  }, []);

  useEffect(() => {
    if (externalFlash?.id) {
      triggerFlash(externalFlash.id);
    }
  }, [externalFlash]);

  useEffect(() => {
    if (highlightedIndex >= 0) {
      cardRefs.current.get(highlightedIndex)?.scrollIntoView({ block: 'nearest' });
    }
  }, [highlightedIndex]);

  const handleCardTap = (prod: SearchProductHit) => {
    if (isPosOutOfStock(prod)) {
      return;
    }

    onAdd(prod);
    triggerFlash(prod.id);
  };

  return (
    <div ref={gridRef} className="grid grid-cols-1 gap-3 pt-2.5 pe-2.5 pb-10 @lg:grid-cols-2 @4xl:grid-cols-3 @6xl:grid-cols-4">
      {catalog.map((prod, idx) => {
        const cartQty = cartQtyById.get(prod.id) ?? 0;
        const outOfStock = isPosOutOfStock(prod);
        const isFlashing = !outOfStock && flashingIds.has(prod.id);
        const isHighlighted = idx === highlightedIndex;
        let cardTone = 'cursor-pointer border-[var(--ui-border-base)] bg-[var(--ui-bg-base)] shadow-[var(--ui-elevation-card-rest)] hover:border-emerald-500/50 active:scale-[0.985]';

        if (outOfStock) {
          cardTone = 'cursor-not-allowed border-[var(--ui-border-base)] bg-[var(--ui-bg-subtle)]/70 opacity-60 shadow-none';
        } else if (isFlashing) {
          cardTone = 'cursor-pointer border-emerald-500 bg-emerald-500/10 ring-2 ring-emerald-500/35 active:scale-[0.985] dark:border-emerald-400 dark:bg-emerald-500/15';
        } else if (isHighlighted) {
          cardTone = 'cursor-pointer border-emerald-600/70 bg-emerald-500/[0.04] ring-2 ring-emerald-500/30 active:scale-[0.985] dark:border-emerald-400/70 dark:bg-emerald-500/10';
        } else if (cartQty > 0) {
          cardTone = 'cursor-pointer border-emerald-500/40 bg-[var(--ui-bg-base)] hover:border-emerald-500/60 active:scale-[0.985] dark:border-emerald-400/35';
        }

        let stockLabel = t('page.inStock', { stock: prod.stockOnHand });

        if (prod.productType === 'service') {
          stockLabel = t('rapid.service');
        } else if (outOfStock) {
          stockLabel = t('page.outOfStock');
        }

        let iconTone = 'bg-zinc-950/[0.04] text-zinc-400 dark:bg-white/[0.06]';

        if (outOfStock) {
          iconTone = 'bg-zinc-950/[0.03] text-zinc-300 dark:bg-white/[0.04] dark:text-zinc-600';
        } else if (isFlashing) {
          iconTone = 'bg-emerald-500 text-white shadow-sm';
        }

        return (
          <button
            key={prod.id} type="button" tabIndex={-1} disabled={outOfStock} data-pos-product-id={prod.id}
            data-pos-out-of-stock={outOfStock ? '1' : '0'} data-pos-flashing={isFlashing ? '1' : '0'} data-pos-highlighted={isHighlighted ? '1' : '0'}
            ref={(el) => {
              cardRefs.current.set(idx, el);
            }}
            onMouseDown={(e) => e.preventDefault()} onClick={() => handleCardTap(prod)}
            className={`group relative flex min-h-[94px] scroll-my-3 flex-col justify-between gap-2 rounded-lg border p-3 text-start transition-[transform,border-color,background-color,box-shadow] duration-150 hover:z-20 focus-visible:z-20 ${cardTone}`}
          >
            <span
              role="tooltip" aria-hidden="true" data-pos-tooltip={prod.id}
              className="pointer-events-none invisible absolute top-full start-2 z-30 mt-2 hidden max-w-[280px] rounded-lg bg-zinc-950 px-2.5 py-1.5 text-xs font-medium leading-snug break-words text-white opacity-0 shadow-lg ring-1 ring-white/10 sm:pointer-fine:block group-hover:visible group-hover:opacity-100 group-focus-visible:visible group-focus-visible:opacity-100 dark:bg-zinc-800 dark:text-zinc-50"
            >
              {prod.name}
            </span>
            {cartQty > 0 && (
              <span
                data-pos-qty-badge={prod.id}
                className="font-mono-num pointer-events-none absolute -top-2 -end-2 z-10 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-600 px-1.5 text-[11px] font-bold leading-none text-white shadow-sm ring-2 ring-white dark:bg-emerald-500 dark:ring-zinc-950"
              >
                ×{cartQty}
              </span>
            )}
            <div className="flex w-full items-start justify-between gap-2">
              <p className={`line-clamp-2 min-w-0 flex-1 break-words text-sm font-semibold leading-snug ${outOfStock ? 'text-zinc-500 dark:text-zinc-400' : 'text-zinc-950 dark:text-white'}`}>
                {prod.name}
              </p>
              <span aria-hidden="true" className={`${BADGE_CLS} ${iconTone}`}>
                {isFlashing ? <Check className="size-3.5" /> : <Plus className="size-3.5" />}
              </span>
            </div>
            <div className="flex w-full items-baseline justify-between gap-1.5">
              <p className="min-w-0 flex-1 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                <span className="font-mono-num">{prod.code}</span>
                <span className={outOfStock ? 'font-semibold text-rose-600 dark:text-rose-400' : undefined}> · {stockLabel}</span>
              </p>
              <span className={`font-mono-num shrink-0 whitespace-nowrap text-[13px] font-bold ${outOfStock ? 'text-zinc-400 dark:text-zinc-500' : 'text-emerald-600 dark:text-emerald-400'}`} dir="ltr">
                {formatDisplayCurrency(prod.salePrice, currencyPrefix)}
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );
}
