import { z } from 'zod';

export interface PurchaseFilters {
  tab: 'suppliers' | 'bills' | 'payments';
  search: string;
  supplierId?: string;
  status?: string;
}

export function purchasePath({ tab, search, supplierId, status }: PurchaseFilters, offset: number) {
  const params = new URLSearchParams({ q: search.trim(), offset: String(offset), limit: '30' });

  if (tab === 'suppliers') {
    return `/api/purchases/suppliers?${params.toString()}`;
  }

  params.set('tab', tab);
  params.set('slim', '1');
  params.set('registerOnly', '1');

  if (supplierId) {
    params.set('supplierId', z.uuid().parse(supplierId));
  }

  if (tab === 'bills') {
    params.set('billType', 'VI');
  }

  if (status && status !== 'All') {
    params.set(tab === 'bills' ? 'statusFilter' : 'purchaseStatus', status.toLowerCase());
  }

  return `/api/purchases/overview?${params.toString()}`;
}
