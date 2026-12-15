import { eq } from 'drizzle-orm';
import {
  orgSmartSettings, type accounts, type customers, type products, type salesInvoiceLines, type salesInvoices, type TezAccountTx,
} from '@tezaccount/db';
import {
  isWalkInCustomerName, minorToDecimalString, minorToNumber, type PosCheckoutInput, type PosQuote, type PosSaleType,
} from '@tezaccount/shared';
import { DomainError } from '../../infra/errors.js';
import { createCombinedInvoiceInTx } from '../sales/combined-invoice.service.js';
import type { InvoiceLineRequest, PreparedInvoiceLine } from '../sales/invoice-line-builder.js';
import { resolveMoneyMinor } from '../tranches/tranche-plan.js';

type AccountRow = typeof accounts.$inferSelect;
type CustomerRow = typeof customers.$inferSelect;
type ProductRow = typeof products.$inferSelect;
type InvoiceRow = typeof salesInvoices.$inferSelect;
type InvoiceLineRow = typeof salesInvoiceLines.$inferSelect;

interface BuildPosReceiptParams {
  invoice: InvoiceRow;
  insertedLines: InvoiceLineRow[];
  prodById: Map<string, ProductRow>;
  payload: PosCheckoutInput;
  branchId: string;
  receiptVoucherNo: string | null;
  customerName: string;
  saleType: PosSaleType;
  tenderedMinor: bigint;
  paidMinor: bigint;
  balanceDueMinor: bigint;
  changeMinor: bigint;
}

export function buildPosReceiptDto(params: BuildPosReceiptParams) {
  const { invoice, insertedLines, prodById, payload } = params;

  if (!invoice.dueDate) {
    throw new DomainError('POS Invoice requires a due date', 400, 'INVALID_DUE_DATE');
  }

  return {
    invoiceId: invoice.id, invoiceNumber: invoice.invoiceNumber, branchId: params.branchId, receiptVoucherNo: params.receiptVoucherNo,
    saleDate: payload.saleDate, dueDate: invoice.dueDate, customerName: params.customerName, saleType: params.saleType,
    paymentMode: payload.paymentMode, clientOfflineId: payload.clientOfflineId ?? null,
    subtotal: minorToNumber(invoice.subtotalMinor), discount: minorToNumber(invoice.discountMinor),
    total: minorToNumber(invoice.totalMinor), totalMinor: invoice.totalMinor.toString(),
    paid: minorToNumber(params.paidMinor), paidMinor: params.paidMinor.toString(),
    balanceDue: minorToNumber(params.balanceDueMinor), balanceDueMinor: params.balanceDueMinor.toString(),
    tendered: minorToNumber(params.tenderedMinor), change: minorToNumber(params.changeMinor), notes: invoice.notes ?? '',
    items: insertedLines.map((l) => ({
      productName: prodById.get(l.productId)?.name ?? 'Item', qty: Number(l.qtyUom), qtyBase: Number(l.qtyBase),
      lineTotal: minorToNumber(l.lineTotalMinor), claimExpiresAt: l.claimExpiresAt,
    })),
  };
}

export function assertPosQuote(
  accepted: PosQuote | undefined,
  invoice: { priceListId: string | null; totalMinor: bigint },
  lines: PreparedInvoiceLine[],
  legacyTotalMinor?: string
) {
  const matches = !accepted
    ? legacyTotalMinor === undefined || legacyTotalMinor === invoice.totalMinor.toString()
    : accepted.priceListId === invoice.priceListId
    && accepted.totalMinor === invoice.totalMinor.toString()
    && accepted.lines.length === lines.length
    && lines.every((line, idx) => {
      const quote = accepted.lines[idx];

      return quote?.productId === line.productId
        && quote.unitPriceMinor === line.unitPriceMinor.toString()
        && quote.discountMinor === line.discountMinor.toString()
        && quote.lineTotalMinor === line.lineTotalMinor.toString();
    });

  if (!matches) {
    throw new DomainError(
      `Prices changed. Review the current total of ${minorToDecimalString(invoice.totalMinor)} before confirming this sale.`,
      412,
      'POS_QUOTE_CHANGED'
    );
  }
}

export function assertActivePosBankAccount(acctRows: AccountRow[], bankCode: string): void {
  const bank = acctRows.find((a) => a.code === bankCode);

  if (!bank || !bank.isBankOrCash || bank.status !== 'active' || !bank.allowPaymentReceipt) {
    throw new DomainError(`Invalid POS bank/till nominal ${bankCode}`, 400, 'INVALID_BANK_NOMINAL');
  }
}

interface ExecutePosCreditSaleParams {
  organizationId: string;
  actorId?: string;
  permissions?: Record<string, string[]>;
  isOrgAdmin?: boolean;
  payload: PosCheckoutInput;
  legacyTotalMinor?: string;
  customer: CustomerRow;
  checkoutBranchId: string;
  bankCode: string;
  acctRows: AccountRow[];
  discountedLines: InvoiceLineRequest[];
  prodById: Map<string, ProductRow>;
}

export async function executePosCreditSaleTx(
  tx: TezAccountTx,
  params: ExecutePosCreditSaleParams
) {
  const { organizationId, actorId, permissions, isOrgAdmin, payload, customer, checkoutBranchId, bankCode, acctRows, discountedLines, prodById } = params;
  const [settingsRow] = await tx
    .select({ preferencesJson: orgSmartSettings.preferencesJson })
    .from(orgSmartSettings)
    .where(eq(orgSmartSettings.organizationId, organizationId))
    .limit(1);

  if (settingsRow?.preferencesJson?.allowPosCreditSales === false) {
    throw new DomainError('Credit sales via POS are disabled in organization settings', 403, 'POS_CREDIT_DISABLED');
  }

  if (isWalkInCustomerName(customer.businessName)) {
    throw new DomainError('Walk-in / cash counter customers cannot buy on credit; select a named customer', 400, 'CREDIT_REQUIRES_CUSTOMER');
  }

  if (customer.status !== 'active') {
    throw new DomainError('Cannot post a credit sale for an inactive customer', 400, 'INACTIVE_CUSTOMER');
  }

  const hasTender = payload.tenderedMinor !== undefined || payload.tenderedMajor !== undefined;
  const tenderedMinor = hasTender ? resolveMoneyMinor(payload.tenderedMinor, payload.tenderedMajor, 'tendered') : 0n;

  if (tenderedMinor < 0n) {
    throw new DomainError('Amount received cannot be negative', 400, 'INVALID_TENDER');
  }

  if (tenderedMinor > 0n) {
    assertActivePosBankAccount(acctRows, bankCode);
  }

  const reference = payload.clientOfflineId ? `POS:${payload.clientOfflineId}` : 'POS Counter Sale';
  const notes = payload.notes?.trim() || undefined;
  const { invoice, preparedLines, insertedLines, inlineReceiptResult } = await createCombinedInvoiceInTx(tx, {
    organizationId, actorId, permissions, isOrgAdmin, warehouseId: payload.warehouseId, branchId: checkoutBranchId,
    customerId: customer.id, priceListId: payload.priceListId, invoiceDate: payload.saleDate, reference, notes,
    overrideCreditLimit: Boolean(payload.overrideCreditLimit), skipCreditLimitCheck: false,
    inlineReceipt: tenderedMinor > 0n
      ? { amountMajor: minorToDecimalString(tenderedMinor), paymentMode: payload.paymentMode, bankAccountCode: bankCode, reference, notes }
      : undefined,
    lines: discountedLines,
  });

  assertPosQuote(payload.acceptedQuote, invoice, preparedLines, params.legacyTotalMinor);

  if (invoice.totalMinor <= 0n) {
    throw new DomainError('Credit POS sale total must be greater than zero', 400, 'ZERO_TOTAL_CREDIT_SALE');
  }

  if (tenderedMinor > invoice.totalMinor) {
    const message = `Amount received (${minorToNumber(tenderedMinor)}) exceeds POS total (${minorToNumber(invoice.totalMinor)}); use Cash, Card or Wallet instead`;

    throw new DomainError(message, 400, 'TENDER_EXCEEDS_TOTAL');
  }

  const balanceDueMinor = invoice.totalMinor - tenderedMinor;

  return buildPosReceiptDto({
    invoice, insertedLines, prodById, payload, branchId: checkoutBranchId, receiptVoucherNo: inlineReceiptResult?.voucherNo ?? null,
    customerName: customer.businessName, saleType: balanceDueMinor > 0n ? 'credit' : 'paid',
    tenderedMinor, paidMinor: tenderedMinor, balanceDueMinor, changeMinor: 0n,
  });
}
