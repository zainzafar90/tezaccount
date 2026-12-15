import { useCallback, useRef, useState } from 'react';
import { z } from 'zod';
import { readJsonFile, writeJsonFile } from '../../core/json-file-store';
import { queuedSaleSchema, queueReducer, type QueueEvent, type QueuedSale } from './pos-queue';

const KEEP_SYNCED = 50;

interface LoadedQueue {
  sales: QueuedSale[];
  warning: string | null;
}

function queueFile(organizationId: string): string {
  return `pos-queue-${organizationId}.json`;
}

function loadQueue(organizationId: string): LoadedQueue {
  const stored = readJsonFile(queueFile(organizationId), z.array(queuedSaleSchema));
  const now = Date.now();

  if (stored.status === 'corrupt') {
    return { sales: [], warning: `Saved sales could not be read. A copy was kept as ${stored.backupName}.` };
  }

  const sales = stored.status === 'ok' ? stored.value : [];

  return { sales: queueReducer(queueReducer(sales, { type: 'recover' }, now), { type: 'prune', keepSynced: KEEP_SYNCED }, now), warning: null };
}

export function usePosQueue(organizationId: string) {
  const [initial] = useState(() => loadQueue(organizationId));
  const [sales, setSales] = useState(initial.sales);
  const salesRef = useRef(initial.sales);

  const dispatch = useCallback((event: QueueEvent) => {
    const next = queueReducer(salesRef.current, event, Date.now());

    writeJsonFile(queueFile(organizationId), next);
    salesRef.current = next;
    setSales(next);
  }, [organizationId]);

  const getSales = useCallback(() => salesRef.current, []);

  return { sales, warning: initial.warning, dispatch, getSales };
}
