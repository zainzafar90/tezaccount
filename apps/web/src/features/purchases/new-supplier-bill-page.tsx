import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CURRENCY_BY_CODE, minorToDecimalString, minorToNumber } from '@tezaccount/shared';
import { DocumentDraftPanel } from '../drafts/document-draft-panel';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import type { NavigateFn } from '../../app/nav-items';
import { Button } from '../../components/ui/button';
import { PageSkeleton } from '../../components/ui/page-skeleton';
import { SectionHeader } from '../../components/ui/section-header';
import { usePostingForm } from '../../components/ui/use-posting-form';
import { useSessionQuery } from '../auth/auth.queries';
import { QuickCreatePartyDialog, type QuickCreatedParty } from '../masters/quick-create-party-dialog';
import { QuickCreateProductDialog } from '../masters/quick-create-product-dialog';
import type { ProductMasterDto } from '../masters/masters.types';
import { useSmartSettings } from '../settings/smart-settings.queries';
import { InlineReceiptPanel } from '../sales/inline-receipt-panel';
import { CASH_ACCOUNT_CODE } from '../sales/payment-method-account';
import { SettlementToggle } from '../sales/settlement-toggle';
import { NewSupplierBillHeaderFields } from './new-supplier-bill-header-fields';
import { usePurchasesOverview } from './purchases.api';
import type { PurchasesOverviewDto, PurchasesSupplierDto } from './purchases.types';
import { SupplierBillExpenseRows } from './supplier-bill-expense-rows';
import { BillPostSave, useBillPost, type PostedBill } from './supplier-bill-post';
import { SupplierBillProductRows } from './supplier-bill-product-rows';
import {
  billExpensesTotalMinor, billProductsTotalMinor, canBillOrderDirectly, formatPurchaseAmount, hasPurchaseTaxId, previewForeignBaseAmount,
} from './supplier-bill-rows';
import { useBillEntry } from './use-bill-entry';

export interface NewSupplierBillPageProps { onNavigate: NavigateFn; initialPoId?: string; }
type BillProduct = PurchasesOverviewDto['products'][number];

export function NewSupplierBillPage({ onNavigate, initialPoId }: NewSupplierBillPageProps) {
  const { currencyPrefix } = useLocale();
  const { t } = useTranslation(['purchases', 'common']);
  const ovQuery = usePurchasesOverview();
  const sessionQuery = useSessionQuery();
  const modules = useSmartSettings().data?.modules;
  const fxEnabled = Boolean(modules?.fx);
  const allowClearing = fxEnabled || Boolean(modules?.manufacturing);
  const allowAssets = Boolean(modules?.fixedAssets);
  const entry = useBillEntry(ovQuery.data, initialPoId);
  const { payload, draft, setPay } = entry;
  const { sourcePoId, fxFields, prodRows, expRows, settlement, pay } = payload;
  const hasStockLines = prodRows.some((r) => Boolean(r.productId && Number(r.qty) > 0 && Number(r.unitCost) > 0)) || expRows.some((r) => r.lineRole === 'capitalize_stock');
  const allowLineRoles = hasStockLines || allowClearing || allowAssets;
  const [posted, setPosted] = useState<PostedBill | null>(null);
  const [extraSuppliers, setExtraSuppliers] = useState<PurchasesSupplierDto[]>([]);
  const [extraProducts, setExtraProducts] = useState<BillProduct[]>([]);
  const [newSupplierName, setNewSupplierName] = useState<string | null>(null);
  const [newProductTarget, setNewProductTarget] = useState<{ idx: number; name: string } | null>(null);

  const digits = CURRENCY_BY_CODE.get(fxFields.currencyCode)?.minorDigits ?? 2;
  const prodMinor = billProductsTotalMinor(prodRows, digits);
  const expMinor = billExpensesTotalMinor(expRows, digits);
  const totalMinor = prodMinor + expMinor;
  const totalMajor = digits ? minorToDecimalString(totalMinor, digits) : totalMinor.toString();
  const total = minorToNumber(totalMinor, digits);
  const basePreviewTotal = previewForeignBaseAmount(totalMinor, fxFields.currencyCode, fxFields.exchangeRate);
  const suppliers = [...(ovQuery.data?.suppliers ?? []), ...extraSuppliers];
  const { post, isPending } = useBillPost(
    { payload, draft: draft.source, allowOverbilling: entry.allowOverbilling, total, totalMajor, suppliers },
    entry.idemKeyRef,
    { onSaveAndNew: () => resetForm(true), onPosted: setPosted }
  );
  const { formProps, postButtonProps } = usePostingForm(() => post('sheet'));

  if (ovQuery.isPending || !ovQuery.data) {
    return <PageSkeleton variant="form" label={t('newBill.loading')} />;
  }

  const data = ovQuery.data;
  const showTax = hasPurchaseTaxId(sessionQuery.data?.organization);
  const docPrefix = fxFields.currencyCode !== 'PKR' ? fxFields.currencyCode : currencyPrefix;
  const display = (minor: bigint) => formatPurchaseAmount(minorToNumber(minor, digits), fxFields.currencyCode, currencyPrefix);

  if (!posted && sourcePoId && !data.purchaseOrders.some(po => po.id === sourcePoId && canBillOrderDirectly(po))) {
    return <div role="alert">{t('goods.stale')} <Button onClick={() => onNavigate('purchase-orders')}>{t('page.titles.orders')}</Button></div>;
  }

  function resetForm(keepSupplier: boolean) {
    setPosted(null);
    entry.reset(keepSupplier);
  }

  function handleSupplierCreated(party: QuickCreatedParty) {
    setExtraSuppliers((prev) => [...prev, { ...party, defaultSupplierWarrantyDays: null, balanceDueMinor: '0', balanceDue: 0 }]);
    entry.selectSupplier(party.id);
  }

  function handleProductCreated(p: ProductMasterDto) {
    const idx = newProductTarget?.idx ?? 0;

    setExtraProducts((prev) => [...prev, { ...p, defaultShelfLifeDays: p.defaultShelfLifeDays ?? null, defaultSupplierWarrantyDays: p.defaultSupplierWarrantyDays ?? null }]);
    entry.setProdRows((rows) => rows.map((r, i) => (i === idx ? { ...r, productId: p.id } : r)));
  }

  return (
    <>
      <form {...formProps} className="space-y-5">
        <SectionHeader
          title={t('newBill.title')} subtitle={t('newBill.subtitle')}
          actions={
            <Button type="button" size="xs" variant="outline" onClick={() => onNavigate('purchases')}><ArrowLeft className="size-3.5 rtl:rotate-180" /> {t('newBill.back')}</Button>
          }
        />
        <DocumentDraftPanel state={draft} payload={payload} onRestore={entry.restore} disabled={isPending} />
        <SettlementToggle value={settlement} nowLabel={t('settlement.cash')} laterLabel={t('settlement.credit')} ariaLabel={t('settlement.label')} onChange={entry.setSettlement} />

        <NewSupplierBillHeaderFields entry={entry} suppliers={suppliers} currencyPrefix={currencyPrefix} fxEnabled={fxEnabled} onCreateSupplier={setNewSupplierName} />

        <SupplierBillProductRows
          products={[...data.products, ...extraProducts]} billCurrency={fxFields.currencyCode} prodRows={prodRows} showTax={showTax}
          setProdRows={entry.setProdRows} onCreateProduct={(idx, name) => setNewProductTarget({ idx, name })}
        />
        {(entry.moreOpen || expRows.length > 0 || allowLineRoles) && (
          <SupplierBillExpenseRows
            expAccounts={data.expenseAccounts ?? []} fixedAssetAccounts={data.fixedAssetAccounts ?? []} clearingAccountCode={data.clearingAccountCode}
            expRows={expRows} showTax={showTax} allowRoles={allowLineRoles}
            canCapitalizeStock={hasStockLines} allowClearing={allowClearing} allowAssets={allowAssets}
            setExpRows={entry.setExpRows}
          />
        )}
        {settlement === 'now' && (
          <InlineReceiptPanel
            alwaysOpen isOpen onToggle={() => undefined} bankAccounts={data.bankAccounts}
            activeBank={pay.bank} cashAccountCode={CASH_ACCOUNT_CODE} mode={pay.mode} amount={pay.amount}
            estimatedTotal={totalMajor} currencyPrefix={docPrefix}
            title={t('settlement.paidFrom')} direction="pay"
            onChangeBank={(bank) => setPay((p) => ({ ...p, bank }))} onChangeMode={(mode) => setPay((p) => ({ ...p, mode }))}
            onChangeAmount={(amount) => setPay((p) => ({ ...p, amount }))}
          />
        )}
        <div className="sticky bottom-[calc(67px+env(safe-area-inset-bottom))] z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ui-border-base bg-ui-bg-base/95 px-4 py-3 shadow-elevation-flyout backdrop-blur lg:bottom-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="text-xs text-ui-fg-muted">{t('lines.totals', { products: display(prodMinor), expenses: display(expMinor) })}</span>
            <div>
              <span className="font-mono-num text-base font-bold text-ui-fg-base">{t('lines.billTotal', { total: display(totalMinor) })}</span>
              {basePreviewTotal !== null && <p className="font-mono-num text-[11px] text-ui-fg-muted">≈ {formatDisplayCurrency(basePreviewTotal, currencyPrefix)}</p>}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" variant="outline" disabled={isPending} onClick={() => void post('new')}>{t('newBill.saveAndNew')}</Button>
            <Button {...postButtonProps} size="sm" variant="primary" disabled={isPending}>{isPending ? t('common:states.posting') : t('actions.postBill')}</Button>
          </div>
        </div>
      </form>
      <QuickCreatePartyDialog
        kind="supplier" open={newSupplierName !== null} initialName={newSupplierName ?? ''}
        onClose={() => setNewSupplierName(null)} onCreated={handleSupplierCreated}
      />
      <QuickCreateProductDialog
        open={newProductTarget !== null} initialName={newProductTarget?.name ?? ''} businessUnits={data.businessUnits}
        onClose={() => setNewProductTarget(null)} onCreated={handleProductCreated}
      />
      <BillPostSave key={posted?.id ?? 'none'} posted={posted} currencyPrefix={docPrefix} onNew={() => resetForm(false)} onClose={() => onNavigate('purchases')} />
    </>
  );
}
