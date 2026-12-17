import {
  formatAllocationModeLabel, formatPaymentModeLabel, formatStatementLine,
  type StatementLineItemDto, type SupplierPaymentStatementDetailDto,
} from '@tezaccount/shared';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Card } from './card';
import { ExpandRow, type FactItem } from './expand-row';
import { friendlyDate } from './friendly-date';
import { formatMajorMoney } from './money';
import { RegisterRow, SectionTitle } from './register';
import type { StatementRow } from './statement-period';
import { font, space } from './tokens';

function itemFacts(items: StatementLineItemDto[], ccy: string): FactItem[] {
  return items.map((item) => {
    const label = item.serialNumber ? `${item.productName} (${item.serialNumber})` : item.productName;
    const total = formatMajorMoney(item.lineTotal, ccy);

    if (item.kind === 'bill_line') {
      return { label, value: item.qty === null ? total : `${item.qty} × · ${total}` };
    }

    return { label, value: total, sub: formatStatementLine(item) };
  });
}

function paymentFacts(detail: SupplierPaymentStatementDetailDto, ccy: string): FactItem[] {
  const facts: FactItem[] = [{ label: 'Method', value: formatPaymentModeLabel(detail.paymentMode) }];
  const bank = [detail.bankCode, detail.bankName].filter(Boolean).join(' · ');

  if (bank) {
    facts.push({ label: 'Account', value: bank });
  }

  if (detail.allocations.length > 0 && detail.allocationMode) {
    facts.push({ label: 'Allocation', value: formatAllocationModeLabel(detail.allocationMode) });
  }

  if (detail.whtAmount > 0) {
    facts.push({ label: 'Cash paid', value: formatMajorMoney(detail.cashAmount, ccy) });
    facts.push({ label: 'Tax withheld', value: formatMajorMoney(detail.whtAmount, ccy) });
  }

  if (detail.currencyCode && detail.currencyCode.toUpperCase() !== ccy) {
    facts.push({
      label: 'Foreign amount',
      value: `${formatMajorMoney(detail.cashAmountTxn, detail.currencyCode)} at ${detail.exchangeRate}`,
    });
  }

  if (detail.unallocated > 0) {
    facts.push({ label: 'Not yet applied', value: formatMajorMoney(detail.unallocated, ccy) });
  }

  for (const alloc of detail.allocations) {
    facts.push({ label: `${alloc.billNumber} · ${alloc.unitName}`, value: formatMajorMoney(alloc.allocated, ccy) });
  }

  return facts;
}

function entryFacts(row: StatementRow, ccy: string): FactItem[] {
  const facts: FactItem[] = [];

  if (row.paymentDetail) {
    facts.push(...paymentFacts(row.paymentDetail, ccy));
  }

  if (row.items && row.items.length > 0) {
    facts.push(...itemFacts(row.items, ccy));
  }

  return facts;
}

export interface StatementEntriesCardProps {
  party: 'customer' | 'supplier';
  fromDate?: string;
  broughtForward: number;
  rows: StatementRow[];
  baseCurrency?: string;
}

export function StatementEntriesCard({ party, fromDate, broughtForward, rows, baseCurrency = 'PKR' }: StatementEntriesCardProps) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const ccy = baseCurrency.toUpperCase();
  const showBf = Boolean(fromDate || broughtForward !== 0);

  return (
    <Card>
      <SectionTitle title="Entries" detail={`${rows.length}`} />
      {showBf ? (
        <RegisterRow
          title="Brought forward"
          detail={fromDate ? `Before ${friendlyDate(fromDate)}` : undefined}
          amount={formatMajorMoney(broughtForward, ccy)}
        />
      ) : null}
      {rows.length === 0 ? (
        <Text style={styles.empty}>No entries in this period</Text>
      ) : rows.map((row, idx) => {
        const key = `${row.journalId ?? row.voucherNo}-${idx}`;
        const isDebit = row.debit > 0;
        const amount = isDebit ? row.debit : row.credit;
        const reduces = party === 'customer' ? !isDebit : isDebit;
        const amountText = amount > 0
          ? `${reduces ? '− ' : ''}${formatMajorMoney(amount, ccy)}`
          : '—';
        const detail = [friendlyDate(row.date), row.details || row.reference].filter(Boolean).join(' · ');

        return (
          <ExpandRow
            key={key}
            title={row.voucherNo}
            detail={detail}
            amount={amountText}
            caption={`Bal ${formatMajorMoney(row.balance, ccy)}`}
            tone={reduces ? 'positive' : 'money'}
            facts={entryFacts(row, ccy)}
            note={row.notes}
            expanded={openKey === key}
            onToggle={() => setOpenKey((prev) => (prev === key ? null : key))}
          />
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  empty: { ...font.small, paddingHorizontal: space.lg, paddingVertical: space.md },
});
