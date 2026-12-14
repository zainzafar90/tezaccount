import type { TezAccountTx } from '@tezaccount/db';
import type { SettleSupplierRmaInput } from '@tezaccount/shared';
import { postJournalInTx } from '../ledger/journal-writer.js';
import { NOMINAL_CODES } from '../ledger/nominal-codes.js';
import { recordQuarantineUsageTx, recordRmaCreditTx } from './rma-credit-document.js';
import {
  createReplacementStockLotTx,
  resolveRmaDebitAccount,
  type QuarantineRelief,
} from './quarantine-settlement.helper.js';

export interface QuarantineRmaPostingInput {
  organizationId: string;
  actorId?: string;
  branchId: string;
  standardWarehouseId: string;
  settledDate: string;
  outcome: SettleSupplierRmaInput['outcome'];
  supplierId: string | null;
  businessUnitId?: string;
  product: { id: string; defaultSupplierWarrantyDays: number | null };
  relieved: QuarantineRelief;
  totalCostMinor: bigint;
  voucherNo?: string;
  reference: string;
  memo: string;
  debitDescription: string;
  clearDescription: string;
  replacementSerial?: string;
  replacement: {
    lotCode: string;
    qtyBase: string;
    qtyScaled: bigint;
    sourceDocId: (journalId: string | undefined) => string;
  };
}

async function postSettlementJournalTx(tx: TezAccountTx, input: QuarantineRmaPostingInput) {
  if (input.totalCostMinor <= 0n) {
    return null;
  }

  return postJournalInTx(tx, {
    organizationId: input.organizationId,
    branchId: input.branchId,
    actorId: input.actorId,
    voucherType: 'CLM',
    voucherNo: input.voucherNo,
    entryDate: input.settledDate,
    reference: input.reference,
    memo: input.memo,
    lines: [
      {
        accountCode: resolveRmaDebitAccount(input.outcome),
        description: input.debitDescription,
        debitBaseMinor: input.totalCostMinor,
        creditBaseMinor: 0n,
        businessUnitId: input.businessUnitId,
        partyType: input.supplierId ? 'supplier' : undefined,
        partyId: input.supplierId ?? undefined,
        productId: input.product.id,
      },
      {
        accountCode: NOMINAL_CODES.QUARANTINE_STOCK,
        description: input.clearDescription,
        debitBaseMinor: 0n,
        creditBaseMinor: input.totalCostMinor,
        businessUnitId: input.businessUnitId,
        productId: input.product.id,
      },
    ],
  });
}

export async function postQuarantineRmaSettlementTx(tx: TezAccountTx, input: QuarantineRmaPostingInput) {
  const { organizationId, settledDate, relieved } = input;
  const journal = await postSettlementJournalTx(tx, input);
  const creditId = input.outcome === 'supplier_credit' && input.supplierId && journal
    ? await recordRmaCreditTx(tx, {
        organizationId, branchId: input.branchId, supplierId: input.supplierId, settledDate,
        reference: input.reference, journalId: journal.id, totalMinor: input.totalCostMinor, relieved,
      })
    : undefined;

  if (!creditId) {
    await recordQuarantineUsageTx(tx, { organizationId, settledDate, journalId: journal?.id, relieved });
  }

  if (input.outcome === 'supplier_replacement') {
    await createReplacementStockLotTx(tx, {
      originalSerial: relieved.qLot.serialNumber,
      replacementSerial: input.replacementSerial,
      organizationId,
      productId: input.product.id,
      standardWarehouseId: input.standardWarehouseId,
      supplierId: input.supplierId,
      lotCode: input.replacement.lotCode,
      settledDate,
      freshWarrantyDays: input.product.defaultSupplierWarrantyDays ?? 90,
      sourceDocId: input.replacement.sourceDocId(journal?.id),
      qtyBase: input.replacement.qtyBase,
      qtyScaled: input.replacement.qtyScaled,
      totalCostMinor: input.totalCostMinor,
    });
  }

  return { journal, creditId };
}
