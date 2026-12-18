import { minorStringToBigInt } from '@tezaccount/shared';
import { formatRupees } from '../../design/money';
import { friendlySaleError } from '../home/home-data';
import type { QueuedSale } from './pos-queue';

export interface SaleCompleteRow {
  label: string;
  value: string;
}

export interface SaleCompleteModel {
  tone: 'ok' | 'danger';
  heading: string;
  total: string;
  subtitle: string;
  callout: { tone: 'ok' | 'warn'; label: string; amount: string } | null;
  rows: SaleCompleteRow[];
  invoiceId: string | null;
}

function buildDetails(sale: QueuedSale, paidMinor: bigint, isCredit: boolean): SaleCompleteRow[] {
  const rows: SaleCompleteRow[] = [];

  if (isCredit) {
    if (paidMinor > 0n) {
      rows.push({ label: 'Cash received now', value: formatRupees(paidMinor) });
    }
  } else {
    rows.push({ label: 'Paid cash', value: formatRupees(paidMinor) });
  }

  if (sale.customerName) {
    rows.push({ label: 'Customer', value: sale.customerName });
  }

  if (sale.priceListName) {
    rows.push({ label: 'Price list', value: sale.priceListName });
  }

  return rows;
}

export function buildSaleCompleteModel(sale: QueuedSale, online: boolean): SaleCompleteModel {
  const totalMinor = minorStringToBigInt(sale.totalMinor);
  const paidMinor = minorStringToBigInt(sale.tenderedMinor);
  const total = formatRupees(totalMinor);
  const isCredit = sale.saleType === 'credit' || sale.payload.saleType === 'credit';

  if (sale.status === 'rejected') {
    return {
      tone: 'danger',
      heading: 'Sale was not posted',
      total,
      subtitle: friendlySaleError(sale.reason),
      callout: null,
      rows: sale.customerName ? [{ label: 'Customer', value: sale.customerName }] : [],
      invoiceId: null,
    };
  }

  const invoiceId = sale.status === 'synced' && sale.invoiceId ? sale.invoiceId : null;
  const rows = buildDetails(sale, paidMinor, isCredit);

  if (isCredit) {
    const onCreditMinor = totalMinor > paidMinor ? totalMinor - paidMinor : 0n;
    const parts = [sale.status === 'synced' ? sale.invoiceNumber : null, sale.customerName ?? null].filter(Boolean);

    return {
      tone: 'ok',
      heading: 'Credit sale complete',
      total,
      subtitle: parts.join(' · ') || 'Posted to customer account',
      callout: onCreditMinor > 0n ? { tone: 'warn', label: 'Added to credit', amount: formatRupees(onCreditMinor) } : null,
      rows,
      invoiceId,
    };
  }

  const changeMinor = paidMinor > totalMinor ? paidMinor - totalMinor : 0n;
  const syncedOffline = sale.status !== 'synced' && !online;
  let subtitle = 'Syncing receipt…';

  if (sale.status === 'synced') {
    subtitle = [sale.invoiceNumber, sale.customerName].filter(Boolean).join(' · ');
  } else if (syncedOffline) {
    subtitle = 'Will sync automatically when back online';
  }

  return {
    tone: 'ok',
    heading: syncedOffline ? 'Saved offline' : 'Cash sale complete',
    total,
    subtitle,
    callout: changeMinor > 0n ? { tone: 'ok', label: 'Change due', amount: formatRupees(changeMinor) } : null,
    rows,
    invoiceId,
  };
}
