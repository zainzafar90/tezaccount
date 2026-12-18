import { useCallback, useMemo, useRef, useState } from 'react';
import type { SearchProductHit } from '../masters/masters-search.api';
import {
  MAX_POS_LINE_QTY, removeCartLine, resolveLastAddedTarget, setCartLineCustomPrice, tryAddCartLine,
  tryChangeCartLineQty, trySetCartLineQty, type PosCartLine, type PosCartLineMutationResult, type PosLineDraft,
} from './pos-cart-lines';
import { cartLineStockCapHit, posStockBlock, usePosMaxQtyById } from './pos-stock';

export interface PosCartOptions {
  isLocked: () => boolean; onChange: () => void; reservedById?: ReadonlyMap<string, number>; onQtyLimitExceeded?: (maxQty: number) => void; onStockBlocked?: (name: string, available: number) => void;
}

export function usePosCart(initial: PosCartLine[], { isLocked, onChange, reservedById, onQtyLimitExceeded, onStockBlocked }: PosCartOptions, initialLineDrafts: Record<string, PosLineDraft> = {}) {
  const maxQtyById = usePosMaxQtyById(reservedById);
  const [cart, setCart] = useState<PosCartLine[]>(initial);
  const [lineDrafts, setLineDrafts] = useState<Record<string, PosLineDraft>>(initialLineDrafts);
  const [saleEpoch, setSaleEpoch] = useState(0);
  const cartRef = useRef<PosCartLine[]>(initial);
  const saleEpochRef = useRef(0);
  const seqRef = useRef(0);
  const lastAddedSeqRef = useRef(0);
  const lastAddedIdRef = useRef<string | null>(null);
  const cartQtyById = useMemo(() => new Map(cart.map((line) => [line.productId, line.qty])), [cart]);

  const setLineDraft = useCallback((productId: string, patch: Partial<PosLineDraft>) => {
    setLineDrafts((prev) => {
      const merged = { ...prev[productId], ...patch };

      if (merged.qtyText === undefined && merged.rateText === undefined) {
        if (!prev[productId]) {
          return prev;
        }

        const { [productId]: _removed, ...rest } = prev;

        return rest;
      }

      return { ...prev, [productId]: merged };
    });
  }, []);

  function reserveSeq(): number {
    seqRef.current += 1;

    return seqRef.current;
  }

  /* Late lookups from a finished sale are dropped */
  function add(prod: SearchProductHit, qty = 1, epoch = saleEpochRef.current, scanSeq?: number): boolean {
    if (isLocked() || epoch !== saleEpochRef.current) {
      return false;
    }

    const step = Math.max(1, Number.isFinite(qty) ? Math.floor(qty) : 1);
    const currentQty = cartRef.current.find((line) => line.productId === prod.id)?.qty ?? 0;
    const blocked = posStockBlock(prod, currentQty, step);

    if (blocked) {
      onStockBlocked?.(prod.name, blocked.available);

      return false;
    }

    const result = tryAddCartLine(cartRef.current, prod, qty);

    if (result.overflow) {
      onQtyLimitExceeded?.(MAX_POS_LINE_QTY);

      return false;
    }

    const target = resolveLastAddedTarget({ id: lastAddedIdRef.current, seq: lastAddedSeqRef.current }, { id: prod.id, seq: scanSeq ?? reserveSeq() });

    lastAddedSeqRef.current = target.seq;
    lastAddedIdRef.current = target.id;
    cartRef.current = result.cart;
    onChange();
    setCart(result.cart);

    return true;
  }

  function applyQtyResult(productId: string, result: PosCartLineMutationResult): boolean {
    if (result.overflow) {
      onQtyLimitExceeded?.(MAX_POS_LINE_QTY);

      return false;
    }

    if (!result.cart.some((line) => line.productId === productId)) {
      remove(productId);

      return false;
    }

    lastAddedSeqRef.current = reserveSeq();
    lastAddedIdRef.current = productId;
    cartRef.current = result.cart;

    return true;
  }

  function isStockCapped(productId: string, targetQty: number): boolean {
    const capHit = cartLineStockCapHit(cartRef.current, maxQtyById, productId, targetQty);

    if (!capHit) {
      return false;
    }

    onStockBlocked?.(capHit.name, capHit.available);

    return true;
  }

  function changeQty(productId: string, delta: number) {
    const existing = cartRef.current.find((line) => line.productId === productId);

    if (isLocked() || (existing && delta > 0 && isStockCapped(productId, existing.qty + delta))) {
      return;
    }

    if (!applyQtyResult(productId, tryChangeCartLineQty(cartRef.current, productId, delta))) {
      return;
    }

    setLineDraft(productId, { qtyText: undefined });
    onChange();
    setCart(cartRef.current);
  }

  function setQty(productId: string, nextQty: number): boolean {
    if (isLocked() || isStockCapped(productId, nextQty)) {
      return false;
    }

    if (!applyQtyResult(productId, trySetCartLineQty(cartRef.current, productId, nextQty))) {
      return false;
    }

    onChange();
    setCart(cartRef.current);

    return true;
  }

  function setCustomPrice(productId: string, priceStr: string) {
    if (isLocked()) {
      return;
    }

    const next = setCartLineCustomPrice(cartRef.current, productId, priceStr);

    cartRef.current = next;
    onChange();
    setCart(next);
  }

  function adjustLastQty(delta: number) {
    const targetId = lastAddedIdRef.current ?? cartRef.current[cartRef.current.length - 1]?.productId;

    if (targetId && !isLocked()) {
      changeQty(targetId, delta);
    }
  }

  function remove(productId: string) {
    if (isLocked()) {
      return;
    }

    const next = removeCartLine(cartRef.current, productId);

    if (lastAddedIdRef.current === productId) {
      lastAddedIdRef.current = null;
    }

    cartRef.current = next;
    setLineDraft(productId, { qtyText: undefined, rateText: undefined });
    onChange();
    setCart(next);
  }

  function reset() {
    saleEpochRef.current += 1;
    lastAddedSeqRef.current = reserveSeq();
    lastAddedIdRef.current = null;
    cartRef.current = [];
    setLineDrafts({});
    setSaleEpoch(saleEpochRef.current);
    setCart([]);
  }

  return {
    cart, lineDrafts, setLineDraft, saleEpoch, cartQtyById, maxQtyById, reserveSeq,
    add, changeQty, setQty, setCustomPrice, adjustLastQty, remove, reset,
  };
}
