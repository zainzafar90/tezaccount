import { useCallback, useMemo, useRef, useState } from 'react';
import type { SearchProductHit } from '../masters/masters-search.api';
import {
  MAX_POS_LINE_QTY,
  removeCartLine,
  resolveLastAddedTarget,
  setCartLineCustomPrice,
  tryAddCartLine,
  tryChangeCartLineQty,
  trySetCartLineQty,
  type PosLineDraft,
} from './pos-cart-lines';
import type { PosCartLine } from './pos-cart-panel';

export interface PosCartOptions {
  isLocked: () => boolean;
  onChange: () => void;
  onQtyLimitExceeded?: (maxQty: number) => void;
}

export function usePosCart(
  initial: PosCartLine[],
  { isLocked, onChange, onQtyLimitExceeded }: PosCartOptions,
  initialLineDrafts: Record<string, PosLineDraft> = {}
) {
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

  function clearLineDraft(productId: string) {
    setLineDraft(productId, { qtyText: undefined, rateText: undefined });
  }

  function reserveSeq(): number {
    seqRef.current += 1;

    return seqRef.current;
  }

  /* Late lookups from a finished sale are dropped */
  function add(prod: SearchProductHit, qty = 1, epoch = saleEpochRef.current, scanSeq?: number): boolean {
    if (isLocked() || epoch !== saleEpochRef.current) {
      return false;
    }

    const result = tryAddCartLine(cartRef.current, prod, qty);

    if (result.overflow) {
      onQtyLimitExceeded?.(MAX_POS_LINE_QTY);

      return false;
    }

    const effectiveSeq = scanSeq ?? reserveSeq();
    const target = resolveLastAddedTarget({ id: lastAddedIdRef.current, seq: lastAddedSeqRef.current }, { id: prod.id, seq: effectiveSeq });

    lastAddedSeqRef.current = target.seq;
    lastAddedIdRef.current = target.id;
    cartRef.current = result.cart;
    onChange();
    setCart(result.cart);

    return true;
  }

  function changeQty(productId: string, delta: number) {
    if (isLocked()) {
      return;
    }

    const result = tryChangeCartLineQty(cartRef.current, productId, delta);

    if (result.overflow) {
      onQtyLimitExceeded?.(MAX_POS_LINE_QTY);

      return;
    }

    if (!result.cart.some((line) => line.productId === productId)) {
      remove(productId);

      return;
    }

    lastAddedSeqRef.current = reserveSeq();
    lastAddedIdRef.current = productId;
    cartRef.current = result.cart;
    setLineDraft(productId, { qtyText: undefined });
    onChange();
    setCart(result.cart);
  }

  function setQty(productId: string, nextQty: number) {
    if (isLocked()) {
      return;
    }

    const result = trySetCartLineQty(cartRef.current, productId, nextQty);

    if (result.overflow) {
      onQtyLimitExceeded?.(MAX_POS_LINE_QTY);

      return;
    }

    if (!result.cart.some((line) => line.productId === productId)) {
      remove(productId);

      return;
    }

    lastAddedSeqRef.current = reserveSeq();
    lastAddedIdRef.current = productId;
    cartRef.current = result.cart;
    onChange();
    setCart(result.cart);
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
    clearLineDraft(productId);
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
    cart, lineDrafts, setLineDraft, saleEpoch, cartQtyById, reserveSeq,
    add, changeQty, setQty, setCustomPrice, adjustLastQty, remove, reset,
  };
}
