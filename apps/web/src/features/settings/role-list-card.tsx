import { useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { IconButton } from '../../components/ui/icon-button';
import { Input } from '../../components/ui/input';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import type { GovernanceRoleDto } from '../governance/governance.api';

export interface RoleListCardProps {
  roles: GovernanceRoleDto[];
  selectedId: string | undefined;
  isAdding: boolean;
  canManage?: boolean;
  onSelect: (id: string) => void;
  onDelete: (id: string, name: string) => void;
  onAdd: (name: string) => Promise<boolean>;
}

const ROW_CLS = 'relative flex w-full items-start justify-between gap-3 px-4 py-3 text-start transition-colors sm:px-6';
const ACTIVE_ROW_CLS = 'bg-ui-bg-highlight shadow-[inset_2px_0_0_0_var(--fg-interactive)]';
const INACTIVE_ROW_CLS = 'hover:bg-ui-bg-base-hover';

export function RoleListCard({ roles, selectedId, isAdding, canManage = true, onSelect, onDelete, onAdd }: RoleListCardProps) {
  const { t } = useTranslation(['settings', 'common']);
  const [newRoleName, setNewRoleName] = useState('');

  async function handleAdd(e: FormEvent) {
    e.preventDefault();

    if (await onAdd(newRoleName.trim())) {
      setNewRoleName('');
    }
  }

  return (
    <Container className="self-start">
      <ContainerHeader title={t('roles.title')} />
      <div className="divide-y divide-ui-border-base">
        {roles.map((r) => {
          const active = selectedId === r.id;
          const rowCls = cn(ROW_CLS, active ? ACTIVE_ROW_CLS : INACTIVE_ROW_CLS);
          const desc = r.description ?? t('roles.customRole');
          const body = (
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-ui-fg-base">{r.name}</span>
              <span className="mt-0.5 line-clamp-2 block text-sm text-ui-fg-subtle">{desc}</span>
            </span>
          );

          if (r.isSystemTemplate) {
            return (
              <button key={r.id} type="button" aria-pressed={active} onClick={() => onSelect(r.id)} className={cn(rowCls, 'cursor-pointer')}>
                {body}
                <Badge className="shrink-0">{t('roles.builtIn')}</Badge>
              </button>
            );
          }

          return (
            <div key={r.id} className={rowCls}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => onSelect(r.id)}
                className="min-w-0 flex-1 cursor-pointer text-start after:absolute after:inset-0 after:content-['']"
              >
                {body}
              </button>
              {canManage && (
                <IconButton
                  variant="transparent"
                  size="xs"
                  aria-label={t('roles.deleteAria', { name: r.name })}
                  title={t('roles.deleteAria', { name: r.name })}
                  onClick={() => onDelete(r.id, r.name)}
                  className="relative z-10 hover:text-ui-fg-error"
                >
                  <Trash2 />
                </IconButton>
              )}
            </div>
          );
        })}
      </div>

      {canManage && (
        <ContainerSection>
          <form onSubmit={(e) => void handleAdd(e)} className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <Input id="new-role-name" label={t('roles.newRole')} value={newRoleName} onChange={(e) => setNewRoleName(e.target.value)} placeholder={t('roles.newRolePlaceholder')} required />
            </div>
            <Button type="submit" size="sm" className="shrink-0" disabled={isAdding}>
              <Plus className="size-4" />
              <span>{t('common:actions.add')}</span>
            </Button>
          </form>
        </ContainerSection>
      )}
    </Container>
  );
}
