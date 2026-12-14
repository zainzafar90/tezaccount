import { requestJson } from '../../app/http-client';

export interface PriceListDto {
  id: string;
  name: string;
  description: string | null;
  isDefault: boolean;
  status: string;
  productCount: number;
  customerCount: number;
}

export interface PriceListProduct {
  id: string;
  code: string;
  name: string;
  salePrice: string;
  customPrice: string | null;
  overrideDiscounts: boolean | null;
}

export interface PriceListCustomer {
  id: string;
  accountNumber: string;
  name: string;
  assigned: boolean;
}

export interface PriceListsOverviewResponse {
  priceLists: PriceListDto[];
  selected: PriceListDto | null;
  total: number;
}

export type PriceListPatch = { name?: string; description?: string | null; isDefault?: boolean; status?: 'active' | 'inactive' };
export type PriceListRateItem = { productId: string; customPriceMajor: string | number; overrideDiscounts: boolean };

const endpoint = '/api/inventory/price-lists';

function listPath(id: string, suffix = '') {
  return `${endpoint}/${encodeURIComponent(id)}${suffix}`;
}

function sendJson<T>(path: string, method: string, body?: unknown): Promise<T> {
  return requestJson<T>(path, body === undefined ? { method } : { method, body: JSON.stringify(body) });
}

export function fetchPriceListsOverview(filter: string) {
  return requestJson<PriceListsOverviewResponse>(endpoint + '?' + filter);
}

export function fetchPriceListOptions() {
  return requestJson<{ priceLists: Pick<PriceListDto, 'id' | 'name' | 'isDefault'>[] }>(endpoint + '/options');
}

export function fetchPriceListCustomers(id: string, filter: string) {
  return requestJson<{ customers: PriceListCustomer[]; total: number }>(listPath(id, '/customers?' + filter));
}

export function fetchPriceListProducts(id: string, filter: string) {
  return requestJson<{ products: PriceListProduct[]; total: number }>(listPath(id, '/products?' + filter));
}

export function createPriceListApi(payload: { name: string; description?: string; isDefault?: boolean }) {
  return sendJson<{ ok: boolean; priceList: { id: string; name: string } }>(endpoint, 'POST', payload);
}

export function savePriceListRatesApi(id: string, items: PriceListRateItem[]) {
  return sendJson<{ ok: boolean; updatedCount: number }>(listPath(id, '/rates'), 'PUT', { items });
}

export function assignPriceListCustomersApi(id: string, customerId: string, assigned: boolean) {
  return sendJson<{ ok: boolean; assignedCount: number }>(listPath(id, '/customers'), 'PUT', {
    customerIds: assigned ? [customerId] : [],
    scopeCustomerIds: [customerId],
  });
}

export function updatePriceListApi(id: string, payload: PriceListPatch) {
  return sendJson<{ ok: boolean; priceList: { id: string; name: string; isDefault: boolean; status: string } }>(listPath(id), 'PATCH', payload);
}

export function removePriceListRateApi(id: string, productId: string) {
  return sendJson<{ ok: boolean; id: string; productId: string; removed: boolean }>(
    listPath(id, '/rates/' + encodeURIComponent(productId)), 'DELETE'
  );
}
