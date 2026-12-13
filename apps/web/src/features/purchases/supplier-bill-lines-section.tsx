import type { SupplierBillLineRole } from '@tezaccount/shared';
import { useTranslation } from 'react-i18next';
import { formatDisplayCurrency } from '../../app/format-currency';
import type { PurchasesOverviewDto } from './purchases.types';
import { formatPurchaseAmount } from './supplier-bill-rows';
import { SupplierBillExpenseRows } from './supplier-bill-expense-rows';
import { SupplierBillProductRows } from './supplier-bill-product-rows';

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

export interface SupplierBillLinesProps {
  products: PurchasesOverviewDto['products'];
  expAccounts: Array<{ id: string; code: string; name: string }>;
  fixedAssetAccounts?: Array<{ id: string; code: string; name: string }>;
  clearingAccountCode?: string;
  allowLineRoles?: boolean;
  billCurrency?: string;
  basePreviewTotal?: number | null;
  prodRows: BillProdRow[];
  expRows: BillExpRow[];
  prodTotal: number;
  expTotal: number;
  total: number;
  currencyPrefix: string;
  showTax: boolean;
  showExpenses: boolean;
  onCreateProduct: (idx: number, query: string) => void;
  onAddProd: () => void;
  onUpdateProd: (idx: number, patch: Partial<BillProdRow>) => void;
  onRemoveProd: (idx: number) => void;
  onAddExp: () => void;
  onUpdateExp: (idx: number, patch: Partial<BillExpRow>) => void;
  onRemoveExp: (idx: number) => void;
}

export function SupplierBillLinesSection({
  products,
  expAccounts,
  fixedAssetAccounts = [],
  clearingAccountCode,
  allowLineRoles = false,
  billCurrency,
  basePreviewTotal,
  prodRows,
  expRows,
  prodTotal,
  expTotal,
  total,
  currencyPrefix,
  showTax,
  showExpenses,
  onCreateProduct,
  onAddProd,
  onUpdateProd,
  onRemoveProd,
  onAddExp,
  onUpdateExp,
  onRemoveExp,
}: SupplierBillLinesProps) {
  const { t } = useTranslation(['purchases', 'common']);
  const display = (amount: number) => formatPurchaseAmount(amount, billCurrency ?? 'PKR', currencyPrefix);

  return (
    <>
      <SupplierBillProductRows
        products={products}
        billCurrency={billCurrency}
        prodRows={prodRows}
        showTax={showTax}
        onCreateProduct={onCreateProduct}
        onAddProd={onAddProd}
        onUpdateProd={onUpdateProd}
        onRemoveProd={onRemoveProd}
      />

      {showExpenses && (
        <SupplierBillExpenseRows
          expAccounts={expAccounts}
          fixedAssetAccounts={fixedAssetAccounts}
          clearingAccountCode={clearingAccountCode}
          expRows={expRows}
          showTax={showTax}
          allowRoles={allowLineRoles}
          onAddExp={onAddExp}
          onUpdateExp={onUpdateExp}
          onRemoveExp={onRemoveExp}
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-ui-bg-base px-4 py-3 text-sm shadow-elevation-card-rest">
        <span className="text-xs text-ui-fg-muted">{t('lines.totals', { products: display(prodTotal), expenses: display(expTotal) })}</span>
        <div className="text-end">
          <span className="font-mono-num font-bold text-ui-fg-base">{t('lines.billTotal', { total: display(total) })}</span>
          {basePreviewTotal !== null && basePreviewTotal !== undefined && (
            <p className="font-mono-num text-[11px] text-ui-fg-muted">≈ {formatDisplayCurrency(basePreviewTotal, currencyPrefix)}</p>
          )}
        </div>
      </div>
    </>
  );
}
