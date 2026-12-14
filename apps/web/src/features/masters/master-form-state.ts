import type { WarrantyCapPolicy } from '@tezaccount/shared';
import type {
  BusinessUnitMasterDto, CustomerMasterDto, EditableMasterRecord, MasterEntityTab, MastersOverviewDto, ProductMasterDto, SupplierMasterDto,
} from './masters.types';

export interface MasterFormState {
  name: string;
  code: string;
  phone: string;
  customFields: string[];
  email: string;
  billingAddress: string;
  ntn: string;
  stn: string;
  defaultDiscountPct: string;
  priceListId: string;
  termDays: string;
  creditOrSale: string;
  purchaseCost: string;
  lowStockThreshold: string;
  categoryId: string;
  brandId: string;
  productType: 'stock' | 'service' | 'assembly';
  barcode: string;
  hsCode: string;
  preferredSupplierId: string;
  trackShelfExpiry: boolean;
  trackSerials: boolean;
  supplierWarrantyDays: string;
  customerWarrantyDays: string;
  unitId: string;
  cashAccountId: string;
  priorityRank: string;
  colorHex: string;
  capPolicy: WarrantyCapPolicy;
}

export function buildInitialMasterState(
  entity: MasterEntityTab,
  data: MastersOverviewDto,
  rec?: EditableMasterRecord
): MasterFormState {
  const base: MasterFormState = {
    customFields: Array.from({ length: 4 }, (_, index) =>
      rec && 'customFields' in rec ? rec.customFields?.[index] ?? '' : ''),
    name: '', code: '', phone: '', email: '', billingAddress: '', ntn: '', stn: '',
    defaultDiscountPct: '0', priceListId: '', termDays: '0', creditOrSale: '0', purchaseCost: '0',
    lowStockThreshold: '0', categoryId: '', brandId: '', productType: 'stock', barcode: '', hsCode: '',
    preferredSupplierId: '', trackShelfExpiry: false, trackSerials: false, supplierWarrantyDays: '90', customerWarrantyDays: '30',
    unitId: data.businessUnits.find((u) => u.status === 'active')?.id ?? '', cashAccountId: '', priorityRank: '100',
    colorHex: '#0F766E', capPolicy: 'capped_by_supplier',
  };

  if (!rec) {
    return base;
  }

  if (entity === 'customers' || entity === 'suppliers') {
    const party = rec as CustomerMasterDto | SupplierMasterDto;
    const partyState = {
      ...base, name: party.businessName, phone: party.phone ?? '', email: party.email ?? '',
      billingAddress: party.billingAddress ?? '', ntn: party.ntn ?? '', stn: party.stn ?? '', termDays: String(party.termDays),
    };

    if (entity === 'suppliers') {
      return { ...partyState, supplierWarrantyDays: String((rec as SupplierMasterDto).defaultSupplierWarrantyDays ?? 0) };
    }

    const c = rec as CustomerMasterDto;

    return { ...partyState, defaultDiscountPct: String(c.defaultDiscountPct ?? 0), priceListId: c.priceListId ?? '', creditOrSale: String(c.creditLimit) };
  }

  if (entity === 'products') {
    const p = rec as ProductMasterDto;

    return {
      ...base, name: p.name, code: p.code, barcode: p.barcode ?? '', hsCode: p.hsCode ?? '',
      productType: (p.productType === 'service' || p.productType === 'assembly') ? p.productType : 'stock',
      preferredSupplierId: p.preferredSupplierId ?? '', trackShelfExpiry: Boolean(p.trackShelfExpiry), trackSerials: Boolean(p.trackSerials),
      creditOrSale: String(p.salePrice), purchaseCost: String(p.purchaseCost),
      lowStockThreshold: String(p.lowStockThreshold), categoryId: p.categoryId ?? '', brandId: p.brandId ?? '',
      unitId: p.defaultBusinessUnitId ?? '', capPolicy: p.warrantyCapPolicy,
      supplierWarrantyDays: String(p.defaultSupplierWarrantyDays ?? 0), customerWarrantyDays: String(p.defaultCustomerWarrantyDays ?? 0),
    };
  }

  const u = rec as BusinessUnitMasterDto;

  return { ...base, name: u.name, code: u.code, priorityRank: String(u.priorityRank), colorHex: u.colorHex, cashAccountId: u.defaultCashAccountId ?? '' };
}
