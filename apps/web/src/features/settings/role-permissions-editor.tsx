import { useEffect, useMemo, useState } from 'react';
import { Save } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '../../components/ui/button';
import { cn } from '../../components/ui/cn';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import type { GovernanceOverviewDto } from '../governance/governance.api';
import { useGovernanceMutations } from '../governance/governance.queries';
import { ACTION_KEYS, GROUP_KEYS, resourceLabelKey } from './role-labels';
import { RoleListCard } from './role-list-card';
import { apiErrorMessage } from '../../app/api-error-message';

export interface RolePermissionsEditorProps {
  data: GovernanceOverviewDto;
  canManage?: boolean;
}

export function RolePermissionsEditor({ data, canManage = true }: RolePermissionsEditorProps) {
  const { t } = useTranslation(['settings', 'common']);
  const [selectedRoleId, setSelectedRoleId] = useState(data.roles[0]?.id ?? '');
  const [selectedGroup, setSelectedGroup] = useState('sales');
  const [draftMap, setDraftMap] = useState<Map<string, Set<string>>>(new Map());
  const { createRole, deleteRole, saveRolePermissions } = useGovernanceMutations();

  const selectedRole = data.roles.find((r) => r.id === selectedRoleId) ?? data.roles[0];

  useEffect(() => {
    if (!selectedRole) {
      return;
    }

    const next = new Map<string, Set<string>>();

    for (const perm of selectedRole.permissions) {
      next.set(perm.resourceKey, new Set(perm.actions));
    }

    setDraftMap(next);
  }, [selectedRole]);

  const groups = useMemo(() => [...new Set(data.permissionCatalog.map((c) => c.group))], [data.permissionCatalog]);
  const visibleScopes = useMemo(
    () => data.permissionCatalog.filter((c) => c.group === selectedGroup),
    [data.permissionCatalog, selectedGroup]
  );

  function actionLabel(action: string): string {
    const key = ACTION_KEYS[action];

    return key ? t(key) : action;
  }

  function toggleAction(resourceKey: string, action: string) {
    setDraftMap((prev) => {
      const next = new Map(prev);
      const curr = new Set(next.get(resourceKey) ?? []);

      if (curr.has(action)) {
        curr.delete(action);
      } else {
        curr.add(action);
      }

      next.set(resourceKey, curr);

      return next;
    });
  }

  function scopeLabel(scope: { resourceKey: string; label: string }): string {
    const key = resourceLabelKey(scope.resourceKey);

    return key ? t(key) : scope.label;
  }

  function groupLabel(group: string): string {
    const key = GROUP_KEYS[group];

    return key ? t(key) : group;
  }

  async function handleAddRole(name: string): Promise<boolean> {
    try {
      await createRole.mutateAsync({ name });
      toast.success(t('roles.created', { name }));

      return true;
    } catch (err) {
      toast.error(apiErrorMessage(err));

      return false;
    }
  }

  async function handleDeleteRole(roleId: string, roleName: string) {
    try {
      await deleteRole.mutateAsync(roleId);
      toast.success(t('roles.deleted', { name: roleName }));
      setSelectedRoleId(data.roles[0]?.id ?? '');
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  async function handleSavePermissions() {
    if (!selectedRole) {
      return;
    }

    const payload = visibleScopes.map((scope) => ({
      permissionGroup: scope.group,
      resourceKey: scope.resourceKey,
      actions: [...(draftMap.get(scope.resourceKey) ?? [])],
    }));

    try {
      await saveRolePermissions.mutateAsync({ roleId: selectedRole.id, permissions: payload });
      toast.success(t('roles.saved', { group: groupLabel(selectedGroup), role: selectedRole.name }));
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  return (
    <div className="grid grid-cols-1 gap-2 lg:grid-cols-3">
      <RoleListCard
        roles={data.roles}
        selectedId={selectedRole?.id}
        isAdding={createRole.isPending}
        canManage={canManage}
        onSelect={setSelectedRoleId}
        onDelete={(id, name) => void handleDeleteRole(id, name)}
        onAdd={handleAddRole}
      />

      <Container className="lg:col-span-2">
        <ContainerHeader
          title={t('roles.permissionsFor', { name: selectedRole?.name ?? t('roles.fallbackName') })}
          subtitle={t('roles.hint')}
          actions={canManage && (
            <Button size="sm" onClick={() => void handleSavePermissions()} disabled={saveRolePermissions.isPending || !selectedRole}>
              <Save className="size-3.5" />
              <span>{saveRolePermissions.isPending ? t('common:states.saving') : t('roles.saveSection')}</span>
            </Button>
          )}
        />

        <ContainerSection className="flex flex-wrap gap-1.5">
          {groups.map((grp) => (
            <button
              key={grp}
              type="button"
              aria-pressed={selectedGroup === grp}
              onClick={() => setSelectedGroup(grp)}
              className={cn(
                'cursor-pointer rounded-full border px-3 py-1 text-sm font-medium transition-colors',
                selectedGroup === grp
                  ? 'border-ui-tag-green-border bg-ui-tag-green-bg text-ui-tag-green-text'
                  : 'border-ui-border-base text-ui-fg-subtle hover:bg-ui-bg-base-hover hover:text-ui-fg-base'
              )}
            >
              {groupLabel(grp)}
            </button>
          ))}
        </ContainerSection>

        <div className="divide-y divide-ui-border-base">
          {visibleScopes.map((scope) => {
            const activeSet = draftMap.get(scope.resourceKey) ?? new Set<string>();

            return (
              <div key={scope.resourceKey} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
                <span className="text-sm font-medium text-ui-fg-base">{scopeLabel(scope)}</span>
                <div className="flex flex-wrap items-center gap-2">
                  {scope.actions.map((action) => (
                    <label key={action} className="flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-xs text-ui-fg-subtle shadow-borders-base has-checked:text-ui-fg-base">
                      <input
                        type="checkbox"
                        checked={activeSet.has(action)}
                        disabled={!canManage}
                        onChange={() => toggleAction(scope.resourceKey, action)}
                        className="size-3.5 accent-emerald-600"
                      />
                      <span>{actionLabel(action)}</span>
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </Container>
    </div>
  );
}
