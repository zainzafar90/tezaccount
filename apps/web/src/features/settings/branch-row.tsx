import { useState } from 'react';
import { Archive, ArchiveRestore, Pencil, Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { StatusBadge } from '../../components/ui/status-badge';
import { TableActionsCell, TableCell, TableRow } from '../../components/ui/table';
import type { BranchDto, BranchUpdateInput } from './branches.api';

export const BRANCH_COLUMN_COUNT = 6;

export interface BranchRowProps {
  branch: BranchDto;
  isBusy: boolean;
  onUpdate: (payload: BranchUpdateInput) => Promise<boolean>;
}

export function BranchRow({ branch, isBusy, onUpdate }: BranchRowProps) {
  const { t } = useTranslation(['settings', 'common']);
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(branch.name);
  const [phone, setPhone] = useState(branch.phone ?? '');
  const [address, setAddress] = useState(branch.address ?? '');
  const isActive = branch.status === 'active';

  function startEdit() {
    setName(branch.name);
    setPhone(branch.phone ?? '');
    setAddress(branch.address ?? '');
    setIsEditing(true);
  }

  async function save() {
    if (await onUpdate({ name: name.trim(), phone: phone.trim(), address: address.trim() })) {
      setIsEditing(false);
    }
  }

  if (isEditing) {
    return (
      <tr className="bg-ui-bg-subtle">
        <td colSpan={BRANCH_COLUMN_COUNT} className="space-y-3 px-4 py-3 whitespace-normal sm:px-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input label={t('branches.name')} value={name} onChange={(e) => setName(e.target.value)} />
            <Input label={t('branches.phone')} value={phone} onChange={(e) => setPhone(e.target.value)} />
            <Input label={t('branches.address')} value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setIsEditing(false)}>{t('common:actions.cancel')}</Button>
            <Button size="sm" variant="primary" disabled={name.trim().length < 2 || isBusy} onClick={() => void save()}>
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
