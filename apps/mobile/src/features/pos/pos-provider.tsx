import { useQueryClient } from '@tanstack/react-query';
import type { MinorUnits } from '@tezaccount/shared';
import { randomUUID } from 'expo-crypto';
import { createContext, useCallback, useContext, useMemo, useReducer, type Dispatch, type ReactNode } from 'react';
import { queryKeys } from '../../core/query-keys';
import { cartReducer, type CartAction, type CartLine } from './pos-cart';
import { buildCheckoutPayload, localIsoDate } from './pos-checkout-payload';
import type { QueuedSale } from './pos-queue';
import { priceCart } from './pos-quote';
import { usePosQueue } from './use-pos-queue';
import { usePosSync, type SyncStatus } from './use-pos-sync';

interface PosContextValue {
  cart: CartLine[];
  cartDispatch: Dispatch<CartAction>;
  sales: QueuedSale[];
  storageWarning: string | null;
  sync: SyncStatus;
  syncNow: () => Promise<void>;
  completeSale: (tenderedMinor: MinorUnits) => QueuedSale;
  dismissSale: (id: string) => void;
}

const PosContext = createContext<PosContextValue | null>(null);

export function PosProvider({
  organizationId,
  autoSync = true,
  children,
}: {
  organizationId: string;
  autoSync?: boolean;
  children: ReactNode;
}) {
  const client = useQueryClient();
  const [cart, cartDispatch] = useReducer(cartReducer, []);
  const { sales, warning, dispatch, getSales } = usePosQueue(organizationId);
  const onSignedOut = useCallback(() => {
    void client.invalidateQueries({ queryKey: queryKeys.session });
  }, [client]);
  const { status, syncNow } = usePosSync({ getSales, dispatch, onSignedOut, autoSync });

  const completeSale = useCallback((tenderedMinor: MinorUnits): QueuedSale => {
    const priced = priceCart(cart);
    const id = `mobile-${randomUUID()}`;
    const payload = buildCheckoutPayload({
      lines: cart,
      quote: priced.quote,
      tenderedMinor,
      saleDate: localIsoDate(new Date()),
      clientOfflineId: id,
      capturedOffline: !status.online,
    });

    dispatch({ type: 'enqueue', sale: { id, createdAt: Date.now(), payload, lines: cart, totalMinor: priced.quote.totalMinor, tenderedMinor: tenderedMinor.toString() } });
    cartDispatch({ type: 'clear' });
    void syncNow();

    const saved = getSales().find((sale) => sale.id === id);

    if (!saved) {
      throw new Error('Sale was not saved on this phone');
    }

    return saved;
  }, [cart, dispatch, getSales, status.online, syncNow]);

  const dismissSale = useCallback((id: string) => dispatch({ type: 'dismiss', id }), [dispatch]);

  const value = useMemo<PosContextValue>(() => ({
    cart, cartDispatch, sales, storageWarning: warning, sync: status, syncNow, completeSale, dismissSale,
  }), [cart, sales, warning, status, syncNow, completeSale, dismissSale]);

  return <PosContext.Provider value={value}>{children}</PosContext.Provider>;
}

export function usePos(): PosContextValue {
  const value = useContext(PosContext);

  if (!value) {
    throw new Error('usePos must be used inside PosProvider');
  }

  return value;
}
