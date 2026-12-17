import {
  formatAllocationModeLabel, formatDisplayDate, formatPaymentModeLabel, formatStatementLine,
  type StatementLineItemDto, type SupplierPaymentStatementDetailDto,
} from '@tezaccount/shared';
import { todayIsoDate } from '../../infra/tenant-defaults.helper.js';
import { getOrRenderScopedPdf } from './pdf-cache.helper.js';
import { A4_CONTENT_W, A4_MARGIN, formatMoney, renderPdfBuffer, type OrgLetterhead } from './pdf-core.helper.js';
import {
  drawA4Letterhead,
  drawPartyAndMetaBox,
  drawTotalsAndSignatures,
  drawVectorTable,
} from './pdf-layout.helper.js';

export interface PartyStatementPdfInput {
  org: OrgLetterhead;
  fromDate: string | null;
  toDate: string | null;
  detailed?: boolean;
  party: { name: string; accountNumber: string; phone: string; termDays: number };
  broughtForward: number;
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
  openByUnit: Array<{ unitName: string; remaining: number }>;
  rows: Array<{
    date: string;
    docType: string;
    details: string;
    notes?: string;
    voucherNo: string;
    debit: number;
    credit: number;
    balance: number;
    items?: StatementLineItemDto[];
    paymentDetail?: SupplierPaymentStatementDetailDto;
  }>;
}

function buildPaymentSubLines(detail: SupplierPaymentStatementDetailDto, currency: string): string[] {
  const bankLabel = [detail.bankCode, detail.bankName].filter(Boolean).join(' · ');
  const parts = [formatPaymentModeLabel(detail.paymentMode), bankLabel].filter(Boolean);

  if (detail.whtAmount > 0) {
    parts.push(`Cash ${formatMoney(detail.cashAmount, '')} + WHT ${formatMoney(detail.whtAmount, '')}`);
  }

  if (detail.currencyCode && detail.currencyCode !== currency) {
    parts.push(`${formatMoney(detail.cashAmountTxn, detail.currencyCode)} @ ${detail.exchangeRate}`);
  }

  if (detail.unallocated > 0) {
    parts.push(`Advance ${formatMoney(detail.unallocated, '')}`);
  }

  const lines = [`  - ${parts.join(' · ')}`];

  if (detail.allocations.length > 0) {
    const splitLabel = formatAllocationModeLabel(detail.allocationMode);

    for (const alloc of detail.allocations) {
      lines.push(`  - ${alloc.billNumber} · ${alloc.unitName} (${splitLabel}): ${formatMoney(alloc.allocated, '')}`);
    }
  }

  return lines;
}

export async function renderPartyStatementPdf(
  kind: 'customer' | 'supplier',
  stmt: PartyStatementPdfInput
): Promise<Buffer> {
  return renderPdfBuffer({ size: 'A4', margin: A4_MARGIN }, (doc) => {
    const fmtDate = (iso: string | null | undefined) => formatDisplayDate(iso, stmt.org.dateFormat);
    const title = kind === 'customer' ? 'CUSTOMER LEDGER STATEMENT' : 'SUPPLIER LEDGER STATEMENT';
    const rangeLabel = stmt.fromDate || stmt.toDate
      ? `${stmt.fromDate ? fmtDate(stmt.fromDate) : 'Start'} to ${stmt.toDate ? fmtDate(stmt.toDate) : 'Today'}`
      : 'All-Time Running Ledger';

    let y = drawA4Letterhead(doc, stmt.org, title, stmt.party.accountNumber, rangeLabel);

    y = drawPartyAndMetaBox(
      doc,
      y,
      kind === 'customer' ? 'Customer Account' : 'Supplier Account',
      [
        stmt.party.name,
        `Account #: ${stmt.party.accountNumber}`,
        stmt.party.phone ? `Phone: ${stmt.party.phone}` : '',
      ].filter(Boolean),
      [
        ['Statement Period', rangeLabel],
        ['Credit Terms', `${stmt.party.termDays} Days`],
        ['Brought Forward', formatMoney(stmt.broughtForward, stmt.org.currency)],
        ['Closing Balance', formatMoney(stmt.closingBalance, stmt.org.currency)],
      ]
    );

    const tableRows: string[][] = [
      ['-', '-', 'Brought Forward Balance', '-', '-', formatMoney(stmt.broughtForward, '')],
    ];

    for (const r of stmt.rows) {
      const detailCell = r.notes ? `${r.details}\n${r.notes}` : r.details;

      tableRows.push([
        fmtDate(r.date),
        r.voucherNo,
        detailCell,
        r.debit > 0 ? formatMoney(r.debit, '') : '-',
        r.credit > 0 ? formatMoney(r.credit, '') : '-',
        formatMoney(r.balance, ''),
      ]);

      if (r.paymentDetail) {
        for (const line of buildPaymentSubLines(r.paymentDetail, stmt.org.currency)) {
          tableRows.push(['', '', line, '', '', '']);
        }
      }

      if (stmt.detailed && r.items && r.items.length > 0) {
        for (const it of r.items) {
          tableRows.push([
            '',
            '',
            `  - ${it.productName} · ${formatStatementLine(it)}`,
            '',
            '',
            '',
          ]);
        }
      }
    }

    y = drawVectorTable(
      doc,
      y,
      [
        { label: 'Date', width: 54 },
        { label: 'Voucher #', width: 88 },
        { label: 'Details', width: 192 },
        { label: 'Debit', width: 58, align: 'right' },
        { label: 'Credit', width: 58, align: 'right' },
        { label: 'Balance', width: A4_CONTENT_W - 450, align: 'right' },
      ],
      tableRows
    );

    const divisionNote = !stmt.toDate && stmt.openByUnit.length > 0
      ? `Current open by Business Unit: ${stmt.openByUnit.map((u) => `${u.unitName}: ${formatMoney(u.remaining, stmt.org.currency)}`).join(' | ')}`
      : 'Please report any discrepancy within 7 days of statement date.';

    drawTotalsAndSignatures(
      doc,
      y,
      [
        { label: 'Brought Forward', value: formatMoney(stmt.broughtForward, stmt.org.currency) },
        { label: 'Period Total Debit', value: formatMoney(stmt.totalDebit, stmt.org.currency) },
        { label: 'Period Total Credit', value: formatMoney(stmt.totalCredit, stmt.org.currency) },
        { label: 'Closing Balance', value: formatMoney(stmt.closingBalance, stmt.org.currency), bold: true, accent: true },
      ],
      ['Prepared By / Accounts', 'Party Verification'],
      divisionNote
    );
  });
}

export function renderCachedStatementPdf(scope: string, orgId: string, kind: 'customer' | 'supplier', stmt: PartyStatementPdfInput, toDate: string | undefined): Promise<Buffer> {
  return getOrRenderScopedPdf(scope, orgId, { kind, day: toDate ? '' : todayIsoDate(), stmt }, () => renderPartyStatementPdf(kind, stmt));
}
