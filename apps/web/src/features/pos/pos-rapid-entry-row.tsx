import type { ChangeEvent, KeyboardEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { minorToDecimalString, minorToNumber } from '@tezaccount/shared';
import { formatDisplayCurrency } from '../../app/format-currency';
import { cn } from '../../components/ui/cn';
import { IconButton } from '../../components/ui/icon-button';
import { TableActionsCell, TableRow } from '../../components/ui/table';
import type { PosCartLine } from './pos-cart-panel';
import { cartLineListRateMinor, cartLineRateMinor } from './pos-cart-totals';
import { rapidLineAmountMinor, type RapidCell } from './pos-rapid-entry-rules';
import type { PosRapidEntryController } from './use-pos-rapid-entry';

export interface PosRapidEntryRowProps {
  line: PosCartLine;
  entry: PosRapidEntryController;
  canOverridePrice: boolean;
  disabled: boolean;
}

export const RAPID_TD = 'h-10 px-4 py-1.5 first:ps-6 last:pe-6';

const CELL_INPUT = 'h-7 w-full rounded-md bg-ui-bg-field px-2 text-end font-mono-num text-sm text-ui-fg-base outline-none transition-[background-color,box-shadow] duration-150 hover:bg-ui-bg-field-hover disabled:cursor-not-allowed disabled:opacity-50';
const CELL_INPUT_OK = 'shadow-borders-base focus:shadow-borders-interactive-with-active';

function plainAmount(minor: bigint): string {
  return formatDisplayCurrency(minorToNumber(minor), '');
}

export function PosRapidEntryRow({ line, entry, canOverridePrice, disabled }: PosRapidEntryRowProps) {
  const { t } = useTranslation('pos');
  const draft = entry.drafts[line.productId];
  const invalidCell = entry.shownIssue?.kind !== 'search' && entry.shownIssue?.productId === line.productId ? entry.shownIssue.kind : null;
  const rateMinor = cartLineRateMinor(line);
  const isManualRate = line.rateOverrideMinor !== undefined;

  function cellProps(cell: RapidCell, value: string, label: string) {
    const isInvalid = invalidCell === cell;

    return {
      ref: entry.registerCell(line.productId, cell),
      type: 'text',
      inputMode: cell === 'qty' ? 'numeric' as const : 'decimal' as const,
      autoComplete: 'off',
      'aria-label': label,
      'aria-invalid': isInvalid || undefined,
      'data-pos-rapid-cell': cell,
      disabled,
      value,
      onChange: (event: ChangeEvent<HTMLInputElement>) => entry.changeCell(line, cell, event.target.value),
      onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => entry.handleCellKeyDown(line, cell, event),
      onBlur: () => entry.handleCellBlur(line, cell),
      className: cn(CELL_INPUT, isInvalid ? 'shadow-borders-error' : CELL_INPUT_OK, cell === 'rate' && isManualRate && 'text-ui-fg-interactive'),
    };
  }

  return (
    <TableRow data-pos-rapid-line={line.productId}>
      <td className={RAPID_TD}>
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="truncate font-medium text-ui-fg-base">{line.name}</span>
          {line.code && <span className="shrink-0 font-mono-num text-xs text-ui-fg-muted">{line.code}</span>}
        </div>
      </td>
      <td className={RAPID_TD}>
        <input {...cellProps('qty', draft?.qty ?? String(line.qty), t('rapid.qtyFor', { name: line.name }))} />
      </td>
      <td className={cn(RAPID_TD, 'text-end')}>
        {canOverridePrice ? (
          <input
            {...cellProps('rate', draft?.rate ?? minorToDecimalString(rateMinor), t('rapid.rateFor', { name: line.name }))}
            data-pos-rate-override={isManualRate || undefined}
            title={isManualRate ? t('rapid.manualRate', { rate: plainAmount(cartLineListRateMinor(line)) }) : undefined}
          />
        ) : (
          <span className="font-mono-num text-ui-fg-base" dir="ltr">{plainAmount(rateMinor)}</span>
        )}
      </td>
      <td className={cn(RAPID_TD, 'text-end font-mono-num font-medium text-ui-fg-base')} data-pos-rapid-amount="true" dir="ltr">
        {plainAmount(rapidLineAmountMinor(line))}
      </td>
      <TableActionsCell>
        <IconButton
          variant="transparent"
          size="xs"
          aria-label={t('rapid.removeLine', { name: line.name })}
          data-pos-line-control="remove"
          disabled={disabled}
          onClick={() => entry.removeLine(line)}
        >
          <Trash2 />
        </IconButton>
      </TableActionsCell>
    </TableRow>
  );
}
