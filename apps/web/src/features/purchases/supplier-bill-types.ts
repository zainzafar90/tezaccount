import type { SupplierBillLineRole } from '@tezaccount/shared';

export interface BillProdRow {
  key: string;
  productId: string;
  qty: string;
  unitCost: string;
  taxRatePct: string;
  lotCode: string;
  serialNumber?: string;
  warrantyDays: string;
  shelfExpiryDate?: string;
}

export interface BillExpRow {
  key: string;
  lineRole?: SupplierBillLineRole;
  accountCode: string;
  description: string;
  amount: string;
  taxRatePct: string;
  assetCode?: string;
  assetCategory?: string;
  usefulLifeMonths?: string;
  depreciationMethod?: 'slm' | 'wdv';
  wdvRatePct?: string;
}
