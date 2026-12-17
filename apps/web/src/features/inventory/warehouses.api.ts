import { requestJson } from '../../app/http-client';
import { idempotencyHeaders } from '../../app/idempotent-mutation';

export interface WarehouseLocationDto {
  id: string;
  code: string;
  name: string;
  warehouseType: string;
  isDefault: boolean;
  status: string;
  totalUnitsOnHand: number;
}

export interface WarehousesOverviewDto {
  today: string;
  warehouses: WarehouseLocationDto[];
  uoms: Array<{ id: string; code: string; name: string }>;
  productUoms: Array<{
    id: string;
    productName: string;
    uomCode: string;
    conversionFactor: number;
    salePrice: number | null;
  }>;
  stockByLocation: Array<{ productId: string; warehouseId: string; qty: number }>;
  products: Array<{ id: string; code: string; name: string; baseUomId: string | null }>;
}

export interface PageParams {
  limit: number;
  offset: number;
  q?: string;
}

export interface WarehousesPageDto {
  totalWarehouses: number;
  totalUnitsOnHand: number;
  warehouses: WarehouseLocationDto[];
}

export interface TransfersPageDto {
  totalTransfers: number;
  filteredTotalCost: number | null;
  transfers: Array<{
    id: string;
    transferNumber: string;
    transferDate: string;
    fromWarehouseName: string;
    toWarehouseName: string;
    productName: string;
    qtyBase: number;
    totalCost: number;
  }>;
}

export interface LabelsPageDto {
  totalLabels: number;
  totalUnits: number;
  labels: Array<{
    lotId: string;
    productCode: string;
    productName: string;
    lotCode: string;
    serialNumber: string | null;
    warehouseName: string;
    qtyRemaining: number;
    salePrice: number;
  }>;
}

export interface StockAdjustmentsPageDto {
  totalAdjustments: number;
  filteredTotalValue: number | null;
  adjustments: Array<{
    id: string;
    voucherNo: string;
    direction: 'in' | 'out';
    date: string;
    productName: string;
    itemCount?: number;
    reference?: string;
    value: number | null;
  }>;
}

export interface StockAdjustmentDetailDto {
  hideCostAndMargin: boolean;
  adjustment: {
    id: string;
    voucherNo: string;
    direction: 'in' | 'out';
    date: string;
    reference: string;
    memo: string;
    itemCount: number;
    totalQty: number;
    totalValue: number | null;
  };
  lines: Array<{
    productCode: string;
    productName: string;
    warehouseName: string;
    lotCode: string | null;
    serialNumber: string | null;
    qty: number;
    unitCost: number | null;
    lineValue: number | null;
  }>;
  journalLines: Array<{ code: string; account: string; description: string; debit: number; credit: number }>;
}

type Payload = Record<string, unknown>;

export function fetchWarehousesOverview(signal?: AbortSignal): Promise<WarehousesOverviewDto> {
  return requestJson<WarehousesOverviewDto>('/api/inventory/warehouses-overview', { signal });
}

export function fetchStockAdjustmentDetail(id: string, signal?: AbortSignal): Promise<StockAdjustmentDetailDto> {
  return requestJson<StockAdjustmentDetailDto>(`/api/inventory/adjustments/${encodeURIComponent(id)}`, { signal });
}

export function fetchInventoryPage<T>(path: string, p: PageParams, signal?: AbortSignal): Promise<T> {
  const qs = new URLSearchParams({ limit: String(p.limit), offset: String(p.offset) });

  if (p.q) {
    qs.set('q', p.q);
  }

  return requestJson<T>(`/api/inventory/${path}?${qs.toString()}`, { signal });
}

function sendJson<T = { ok: boolean }>(path: string, method: string, payload: Payload, headers?: HeadersInit): Promise<T> {
  return requestJson<T>(`/api/inventory/${path}`, { method, headers, body: JSON.stringify(payload) });
}

export function postWarehouse(payload: Payload) {
  return sendJson('warehouses', 'POST', payload);
}

export function patchWarehouse(id: string, payload: Payload) {
  return sendJson(`warehouses/${id}`, 'PATCH', payload);
}

export function postStockAdjustment(payload: Payload, idempotencyKey?: string) {
  return sendJson<{ ok: boolean; voucherNo: string }>('adjustments', 'POST', payload, idempotencyHeaders(idempotencyKey));
}

export function postStockTransfer({ idempotencyKey, ...payload }: Payload & { idempotencyKey: string }) {
  return sendJson<{ ok: boolean; transfer: { transferNumber: string; qtyBase: number } }>(
    'transfers', 'POST', payload, { 'Idempotency-Key': idempotencyKey }
  );
}

export function postUom(payload: Payload) {
  return sendJson('uoms', 'POST', payload);
}

export function postProductUom(productId: string, payload: Payload) {
  return sendJson(`products/${productId}/uoms`, 'POST', payload);
}
