import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Card } from './card';
import { formatMajorMoney } from './money';
import { RegisterRow } from './register';
import { colors } from './tokens';

export interface JournalLineItem {
  code: string;
  account: string;
  description: string;
  debit: number;
  credit: number;
}

export function CollapsibleJournal({ lines, currency = 'PKR' }: { lines: JournalLineItem[]; currency?: string }) {
  const [open, setOpen] = useState(false);

  if (lines.length === 0) {
    return null;
  }

  return (
    <Card>
      <RegisterRow
        title="Journal entries"
        detail={`${lines.length} ${lines.length === 1 ? 'line' : 'lines'}`}
        trailing={<Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />}
        onPress={() => setOpen((prev) => !prev)}
      />
      {open ? lines.map((line, idx) => {
        const isDebit = line.debit > 0;
        const amount = isDebit ? line.debit : line.credit;
        const detail = [line.code, line.description].filter(Boolean).join(' · ') || undefined;

        return (
          <RegisterRow
            key={`${line.code}-${idx}`}
            title={line.account || line.code}
            detail={detail}
            amount={formatMajorMoney(amount, currency)}
            caption={isDebit ? 'Debit' : 'Credit'}
          />
        );
      }) : null}
    </Card>
  );
}
