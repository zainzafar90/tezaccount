import { useState, type ChangeEvent } from 'react';
import { Archive, ArchiveRestore, Pencil, Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { StatusBadge } from '../../components/ui/status-badge';
import { TableActionsCell, TableCell, TableRow } from '../../components/ui/table';
import type { BranchDto, BranchUpdateInput } from './settings.api';

export const BRANCH_COLUMN_COUNT = 6;

function draftOf(branch: BranchDto) {
  return { name: branch.name, phone: branch.phone ?? '', address: branch.address ?? '' };
}

interface BranchRowProps {
  branch: BranchDto;
  isBusy: boolean;
  onUpdate: (payload: BranchUpdateInput) => Promise<boolean>;
}

export function BranchRow({ branch, isBusy, onUpdate }: BranchRowProps) {
  const { t } = useTranslation(['settings', 'common']);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(() => draftOf(branch));
  const isActive = branch.status === 'active';

  function bind(key: keyof typeof draft) {
    return { value: draft[key], onChange: (e: ChangeEvent<HTMLInputElement>) => setDraft({ ...draft, [key]: e.target.value }) };
  }

  function startEdit() {
    setDraft(draftOf(branch));
    setIsEditing(true);
  }

  async function save() {
    if (await onUpdate({ name: draft.name.trim(), phone: draft.phone.trim(), address: draft.address.trim() })) {
      setIsEditing(false);
    }
  }

  if (isEditing) {
    return (
      <tr className="bg-ui-bg-subtle">
        <td colSpan={BRANCH_COLUMN_COUNT} className="space-y-3 px-4 py-3 whitespace-normal sm:px-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input label={t('branches.name')} {...bind('name')} />
            <Input label={t('branches.phone')} {...bind('phone')} />
            <Input label={t('branches.address')} {...bind('address')} />
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setIsEditing(false)}>{t('common:actions.cancel')}</Button>
            <Button size="sm" variant="primary" disabled={draft.name.trim().length < 2 || isBusy} onClick={() => void save()}>
              {t('branches.save')}
            </Button>
          </div>
        </td>
      </tr>
    );
  }

  return (
    <TableRow>
      <TableCell className="font-mono-num font-medium text-ui-fg-base">{branch.code}</TableCell>
      <TableCell>
        <span className="inline-flex max-w-72 items-center gap-2">
          <span className="truncate text-ui-fg-base" title={branch.name}>{branch.name}</span>
          {branch.isDefault && <Badge color="emerald">{t('business.default')}</Badge>}
        </span>
      </TableCell>
      <TableCell className="font-mono-num">{branch.phone || '—'}</TableCell>
      <TableCell className="max-w-72 truncate" title={branch.address ?? undefined}>{branch.address || '—'}</TableCell>
      <TableCell><StatusBadge status={branch.status} /></TableCell>
      <TableActionsCell>
        <RowActionMenu
          groups={[
            [{ label: t('common:actions.edit'), icon: <Pencil />, onClick: startEdit }],
            [
              !branch.isDefault && isActive && {
                label: t('branches.setDefault'), icon: <Star />, disabled: isBusy, onClick: () => void onUpdate({ isDefault: true }),
              },
              !branch.isDefault && {
                label: isActive ? t('branches.archive') : t('branches.activate'),
                icon: isActive ? <Archive /> : <ArchiveRestore />,
                disabled: isBusy,
                onClick: () => void onUpdate({ status: isActive ? 'inactive' : 'active' }),
              },
            ],
          ]}
        />
      </TableActionsCell>
    </TableRow>
  );
}
