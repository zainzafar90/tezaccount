import { toMinor, type DocumentDraftPayload } from '@tezaccount/shared';
import { Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../components/ui/cn';
import { Input } from '../../components/ui/input';
import { Select, type SelectOption } from '../../components/ui/select';

export type DraftLine = Extract<DocumentDraftPayload, { kind: 'journal' }>['lines'][number];

function amount(value: string) {
  if (!value) {
    return 0n;
  }

  return /^\d+(\.\d{1,2})?$/.test(value) ? toMinor(value) : null;
}

export function journalDraftTotals(lines: Array<{ debit: string; credit: string }>) {
  let totalDr = 0n;
  let totalCr = 0n;
  let valid = lines.length >= 2;

  for (const line of lines) {
    const debit = amount(line.debit);
    const credit = amount(line.credit);

    if (debit === null || credit === null || (debit > 0n) === (credit > 0n)) {
      valid = false;
    }

    totalDr += debit ?? 0n;
    totalCr += credit ?? 0n;
  }

  return { totalDr, totalCr, isBalanced: valid && totalDr === totalCr };
}

interface Props {
  line: DraftLine;
  first: boolean;
  canRemove: boolean;
  accountOptions: SelectOption[];
  projectOptions: SelectOption[];
  onChange: (patch: Partial<DraftLine>) => void;
  onRemove: () => void;
}

export function JournalLineFields({ line, first, canRemove, accountOptions, projectOptions, onChange, onRemove }: Props) {
  const { t } = useTranslation(['accounting', 'common']);
  const showProject = projectOptions.length > 0 || Boolean(line.projectId);
  const amountFields = [
    { key: 'debit', other: 'credit', label: t('common:fields.debit') },
    { key: 'credit', other: 'debit', label: t('common:fields.credit') },
  ] as const;
  const unavailable = line.projectId && !projectOptions.some(p => p.value === line.projectId);

  return (
    <div className={cn('grid grid-cols-12 items-end gap-2 lg:[&>div]:col-span-1', showProject
      ? 'lg:grid-cols-[4fr_2fr_2fr_3.5fr_2rem]'
      : 'lg:grid-cols-[6fr_2fr_3fr_2rem]')}>
      <div className="col-span-12 min-w-0">
        <Select
          searchable label={first ? t('common:fields.account') : undefined} ariaLabel={t('common:fields.account')}
          placeholder={t('manual.accountSearch')} value={line.accountCode} options={accountOptions}
          onChange={accountCode => onChange({ accountCode })}
        />
      </div>
      {amountFields.map(({ key, other, label }) => (
        <div key={key} className={showProject ? 'col-span-6 min-w-0' : 'col-span-5 min-w-0'}>
          <Input
            label={first ? label : undefined} aria-label={label} placeholder="0.00" value={line[key]} isMono
            onChange={e => onChange({ [key]: e.target.value, [other]: e.target.value ? '' : line[other] })}
          />
        </div>
      ))}
      {showProject && (
        <div className="col-span-10 min-w-0">
          <Select
            searchable clearable label={first ? t('manual.project') : undefined} ariaLabel={t('manual.project')}
            placeholder={unavailable ? t('manual.projectUnavailable') : t('manual.noProject')}
            value={line.projectId ?? ''} options={projectOptions} onChange={value => onChange({ projectId: value || undefined })}
          />
        </div>
      )}
      <div className="col-span-2 flex h-10 items-center sm:h-8">
        <button
          type="button" onClick={onRemove} disabled={!canRemove} aria-label={t('manual.removeLine')}
          className="cursor-pointer rounded-lg p-1.5 text-ui-fg-muted outline-none hover:bg-ui-bg-base-hover hover:text-ui-fg-error focus-visible:shadow-borders-focus disabled:cursor-not-allowed disabled:opacity-30"
        >
          <Trash2 className="size-4" />
        </button>
      </div>
    </div>
  );
}
