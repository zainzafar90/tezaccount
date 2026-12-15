import type { ParseKeys } from 'i18next';
import { minorToDecimalString, toMinor } from '@tezaccount/shared';

type PlatformKey = ParseKeys<'platform'>;

export const SAMPLE_CSV: Record<string, string> = {
  customers: 'accountNo,customerName,phone,discountPct,creditLimit\nCUS-2001,Al-Madina Traders,0300-1112233,5%,"250,000"',
  suppliers: 'accountNo,supplierName,phone,whtRatePct\nSUP-2001,Lahore Mobile Wholesale,0321-4445566,4.5',
  coa: 'code,name,category,sectionCode,isBankOrCash\n230915,HBL Hall Road Current,asset,2309,true',
  products_opening_stock: 'code,name,salesPrice,costPrice,openingStock,lotCode\nLCD-15-PRO,iPhone 15 6.1" OLED Panel,28500,21000,6,OS-15-A',
  price_lists: 'priceListName,productCode,customPrice,overrideDiscounts,customerCode\nHall Road Wholesale,LCD-15-PRO,26500,true,CUS-2001',
  customer_opening_balances: 'accountNumber,invoiceNo,invoiceDate,dueDate,amount,divisionCode\nCUS-2001,INV-9692,2026-11-18,2026-12-15,75000,MOB',
  supplier_opening_balances: 'accountNumber,billNo,billDate,dueDate,amount,divisionCode\nSUP-2001,BILL-4410,2026-11-20,2026-12-20,120000,MOB',
  opening_balances: 'accountCode,debit,credit,memo\n230901,50000,0,Opening Cash\n310201,0,50000,Opening Equity',
};

export const DATASET_LABEL_KEYS: Record<string, PlatformKey> = {
  customers: 'octal.datasets.customers',
  suppliers: 'octal.datasets.suppliers',
  coa: 'octal.datasets.coa',
  products_opening_stock: 'octal.datasets.productsOpeningStock',
  price_lists: 'octal.datasets.priceLists',
  customer_opening_balances: 'octal.datasets.customerOpeningBalances',
  supplier_opening_balances: 'octal.datasets.supplierOpeningBalances',
  opening_balances: 'octal.datasets.openingBalances',
};

export const DATED_DATASETS = new Set([
  'products_opening_stock',
  'opening_balances',
  'customer_opening_balances',
  'supplier_opening_balances',
]);

const DEBIT_HEADERS = ['debit', 'closingdebit', 'openingdebit'];
const CREDIT_HEADERS = ['credit', 'closingcredit', 'openingcredit'];

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let quoted = false;

  for (const ch of line) {
    if (ch === '"') {
      quoted = !quoted;
    } else if (ch === ',' && !quoted) {
      cells.push(current);
      current = '';
    } else {
      current += ch;
    }
  }

  cells.push(current);

  return cells.map((cell) => cell.trim());
}

function sumColumn(rows: string[][], index: number): bigint {
  return rows.reduce((total, row) => {
    const raw = (row[index] ?? '').replace(/,/g, '');

    return raw === '' ? total : total + toMinor(raw);
  }, 0n);
}

function groupedMoney(minor: bigint): string {
  const [whole = '0', frac = '00'] = minorToDecimalString(minor).split('.');

  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${frac}`;
}

function summariseTrialBalance(header: string[], rows: string[][]): string | null {
  const dr = header.findIndex((h) => DEBIT_HEADERS.includes(h));
  const cr = header.findIndex((h) => CREDIT_HEADERS.includes(h));

  if (dr < 0 || cr < 0) {
    return null;
  }

  return `Dr ${groupedMoney(sumColumn(rows, dr))} / Cr ${groupedMoney(sumColumn(rows, cr))}`;
}

export function summariseImportTotals(entityType: string, csvText: string): string | null {
  const [headerLine, ...lines] = csvText.trim().split(/\r?\n/);
  const header = splitCsvLine(headerLine ?? '').map((h) => h.toLowerCase());
  const rows = lines.filter((l) => l.trim() !== '').map(splitCsvLine);

  try {
    if (entityType === 'opening_balances') {
      return summariseTrialBalance(header, rows);
    }

    if (entityType === 'customer_opening_balances' || entityType === 'supplier_opening_balances') {
      const amt = header.indexOf('amount');

      return amt < 0 ? null : `Total ${groupedMoney(sumColumn(rows, amt))}`;
    }
  } catch {
    return null;
  }

  return null;
}
