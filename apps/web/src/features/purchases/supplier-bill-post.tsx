import { useState, type MutableRefObject } from 'react';
import type { BillDraft, DocumentDraftRef } from '@tezaccount/shared';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { formatCurrency } from '../../app/format-currency';
import { buildDocShareUrl } from '../../app/whatsapp-share';
import { VoucherPdfModal } from '../../components/ui/voucher-pdf-modal';
import { PostSaveSheet } from '../sales/post-save-sheet';
import { planSettlement } from '../sales/settlement-plan';
import { useCreateSupplierBillMutation } from './purchases.api';
import type { PurchasesSupplierDto } from './purchases.types';
import { hasPartialBillRows, isBillExpRowComplete, isBillProdRowComplete } from './supplier-bill-rows';

export interface PostedBill {
  id: string;
  number: string;
  total: number;
  partyName: string;
  phone: string;
}

export interface BillPostInput {
  payload: BillDraft;
  draft?: DocumentDraftRef;
  allowOverbilling: boolean;
  total: number;
  totalMajor: string;
  suppliers: PurchasesSupplierDto[];
}

export interface BillPostSaveProps {
  posted: PostedBill | null;
  currencyPrefix: string;
  onNew: () => void;
  onClose: () => void;
}

type BillPostErrorKey = 'newBill.selectSupplier' | 'newBill.rowValidation' | 'newBill.validation' | 'payment.selectBank';

function billPostError({ supplierId, prodRows, expRows }: BillDraft, validCount: number, bankMissing: boolean): BillPostErrorKey | null {
  if (!supplierId) {
    return 'newBill.selectSupplier';
  }

  if (hasPartialBillRows(prodRows, expRows)) {
    return 'newBill.rowValidation';
  }

  if (validCount === 0) {
    return 'newBill.validation';
  }

  return bankMissing ? 'payment.selectBank' : null;
}

export interface BillPostHandlers {
  onSaveAndNew: () => void;
  onPosted: (posted: PostedBill) => void;
}

export function useBillPost(input: BillPostInput, idemKeyRef: MutableRefObject<string>, handlers: BillPostHandlers) {
  const { t } = useTranslation(['purchases', 'common']);
  const createMut = useCreateSupplierBillMutation();

  async function post(after: 'sheet' | 'new') {
    const { supplierId, sourcePoId, hdr, fxFields, prodRows, expRows, settlement, pay } = input.payload;
    const validProds = prodRows.filter(isBillProdRowComplete);
    const validExps = expRows.filter(isBillExpRowComplete);
    const plan = planSettlement({ settlement, typedAmount: pay.amount.trim() || input.totalMajor, total: input.total, mode: pay.mode, bank: pay.bank });
    const errorKey = billPostError(input.payload, validProds.length + validExps.length, plan.kind === 'missing-bank');

    if (errorKey) {
      toast.error(t(errorKey));

      return;
    }

    try {
      const isForeign = fxFields.currencyCode !== 'PKR';
      const exchangeRate = isForeign && fxFields.exchangeRate.trim() ? fxFields.exchangeRate.trim() : undefined;
      const notes = hdr.notes.trim() || undefined;
      const shipmentRef = fxFields.shipmentRef.trim() || undefined;
      const res = await createMut.mutateAsync({
        supplierId, sourcePoId: sourcePoId || undefined, allowOverbilling: input.allowOverbilling,
        billDate: hdr.billDate, dueDate: hdr.dueDate || undefined, reference: hdr.reference.trim() || undefined, notes,
        currencyCode: isForeign ? fxFields.currencyCode : undefined, exchangeRate, shipmentRef,
        idempotencyKey: idemKeyRef.current, draft: input.draft,
        inlinePayment: plan.kind === 'pay'
          ? {
              amountMajor: plan.amountMajor, exchangeRate, notes, bankAccountCode: plan.accountCode,
              paymentMode: plan.paymentMode as 'cash' | 'bank_transfer' | 'cheque',
            }
          : undefined,
        lines: validProds.map((r) => ({
          productId: r.productId, qty: Number(r.qty), unitCostMajor: r.unitCost,
          serialNumber: r.serialNumber?.trim() || undefined,
          taxRatePct: Number(r.taxRatePct) || 0, lotCode: r.lotCode.trim() || undefined,
          shelfExpiryDate: r.shelfExpiryDate?.trim() || undefined,
          supplierWarrantyDays: r.warrantyDays.trim() === '' ? undefined : Number(r.warrantyDays),
        })),
        expenseLines: validExps.map((r) => {
          const role = r.lineRole ?? 'expense';
          const autoClearing = role === 'landed_cost_clearing' || role === 'capitalize_stock';

          return {
            accountCode: autoClearing ? undefined : r.accountCode,
            lineRole: role,
            allocationMethod: role === 'capitalize_stock' ? (r.allocationMethod ?? 'by_value') : undefined,
            description: r.description.trim(), shipmentRef, amountMajor: r.amount, taxRatePct: Number(r.taxRatePct) || 0,
            assetMeta: role === 'fixed_asset'
              ? {
                  assetCode: (r.assetCode ?? '').trim(),
                  name: r.description.trim(),
                  category: r.assetCategory ?? 'Equipment',
                  usefulLifeMonths: Number(r.usefulLifeMonths ?? '60'),
                  depreciationMethod: r.depreciationMethod ?? 'slm',
                  wdvRatePct: r.depreciationMethod === 'wdv' ? Number(r.wdvRatePct) : 0,
                  depreciationStartPolicy: 'full_month' as const,
                }
              : undefined,
          };
        }),
      });

      toast.success(t(plan.kind === 'pay' ? 'newBill.postedWithPayment' : 'newBill.posted', { number: res.bill.billNumber }));
      idemKeyRef.current = crypto.randomUUID();

      if (after === 'new') {
        handlers.onSaveAndNew();

        return;
      }

      const supplier = input.suppliers.find(s => s.id === supplierId);

      handlers.onPosted({ id: res.bill.id, number: res.bill.billNumber, total: input.total, partyName: supplier?.businessName ?? '', phone: supplier?.phone ?? '' });
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  return { post, isPending: createMut.isPending };
}

export function BillPostSave({ posted, currencyPrefix, onNew, onClose }: BillPostSaveProps) {
  const { t } = useTranslation('purchases');
  const [printOpen, setPrintOpen] = useState(false);

  return (
    <>
      <PostSaveSheet
        open={Boolean(posted) && !printOpen}
        title={t('postSave.billTitle')}
        documentNumber={posted?.number ?? ''}
        whatsappUrl={posted ? buildDocShareUrl({
          heading: t('postSave.billShare', { number: posted.number }),
          partyName: posted.partyName,
          total: formatCurrency(posted.total, currencyPrefix),
          phone: posted.phone,
        }) : ''}
        onPrint={() => setPrintOpen(true)}
        onNew={onNew}
        onClose={onClose}
      />
      <VoucherPdfModal
        isOpen={printOpen && Boolean(posted)}
        title={posted?.number ?? ''}
        basePdfUrl={posted ? `/api/purchases/bills/${encodeURIComponent(posted.id)}/pdf` : null}
        filename={posted?.number ?? 'supplier-bill'}
        documentType="VI"
        supportsThermal
        onClose={() => setPrintOpen(false)}
      />
    </>
  );
}
