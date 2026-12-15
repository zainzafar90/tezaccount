import { useState } from 'react';
import { Archive, ArchiveRestore, Pencil, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader } from '../../components/ui/container';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { MasterCreateDrawer } from '../masters/master-create-drawer';
import { useMastersOverview, useToggleMasterStatusMutation } from '../masters/masters.queries';
import type { BusinessUnitMasterDto, EditableMasterRecord } from '../masters/masters.types';
import { BranchesCard } from './branches-card';
import { CompanyProfileCard } from './company-profile-card';

interface BusinessDivisionsCardProps {
  units: BusinessUnitMasterDto[];
  canAdd: boolean;
  isLoading: boolean;
  isToggling: boolean;
  onAdd: () => void;
  onEdit: (unit: BusinessUnitMasterDto) => void;
  onToggleStatus: (unit: BusinessUnitMasterDto) => void;
}

function BusinessDivisionsCard({ units, canAdd, isLoading, isToggling, onAdd, onEdit, onToggleStatus }: BusinessDivisionsCardProps) {
  const { t } = useTranslation(['settings', 'common']);

  return (
    <Container>
      <ContainerHeader
        title={t('business.divisions.title', { count: units.length })}
        subtitle={t('business.divisions.subtitle')}
        actions={
          <Button size="sm" onClick={onAdd} disabled={!canAdd}>
            <Plus className="size-3.5" />
            <span>{t('business.divisions.add')}</span>
          </Button>
        }
      />
      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="min-w-56">{t('common:fields.name')}</TableHeaderCell>
              <TableHeaderCell className="w-32">{t('common:fields.code')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-28">{t('business.divisions.priority')}</TableHeaderCell>
              <TableHeaderCell className="w-32">{t('common:fields.status')}</TableHeaderCell>
              <TableActionsHeaderCell />
            </tr>
          </TableHead>
          <TableBody>
            {units.length === 0 && <TableEmptyRow colSpan={5}>{isLoading ? t('business.divisions.loading') : t('business.divisions.empty')}</TableEmptyRow>}
            {units.map((unit) => {
              const active = unit.status === 'active';

              return (
                <TableRow key={unit.id}>
                  <TableCell>
                    <span className="inline-flex max-w-80 items-center gap-2.5">
                      <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: unit.colorHex }} />
                      <span className="truncate font-medium text-ui-fg-base" title={unit.name}>{unit.name}</span>
                      {unit.isDefault && <Badge color="emerald">{t('business.default')}</Badge>}
                    </span>
                  </TableCell>
                  <TableCell className="font-mono-num">{unit.code}</TableCell>
                  <TableCell isNumeric>{unit.priorityRank}</TableCell>
                  <TableCell><StatusBadge status={unit.status} /></TableCell>
                  <TableActionsCell>
                    <RowActionMenu
                      groups={[[
                        { label: t('common:actions.edit'), icon: <Pencil />, onClick: () => onEdit(unit) },
                        !unit.isDefault && {
                          label: active ? t('branches.archive') : t('branches.activate'),
                          icon: active ? <Archive /> : <ArchiveRestore />,
                          disabled: isToggling,
                          onClick: () => onToggleStatus(unit),
                        },
                      ]]}
                    />
                  </TableActionsCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
    </Container>
  );
}

export function SettingsBusinessPanel() {
  const { t } = useTranslation('common');
  const mastersQuery = useMastersOverview();
  const toggleMut = useToggleMasterStatusMutation();
  const [unitDrawerOpen, setUnitDrawerOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState<EditableMasterRecord | undefined>(undefined);

  const units = mastersQuery.data?.businessUnits ?? [];

  function openAddUnit() {
    setEditingUnit(undefined);
    setUnitDrawerOpen(true);
  }

  async function handleToggleStatus(unit: BusinessUnitMasterDto) {
    const next = unit.status === 'active' ? 'inactive' : 'active';

    try {
      await toggleMut.mutateAsync({ entity: 'business-units', id: unit.id, status: next });
      toast.success(`${unit.name} · ${t(next === 'active' ? 'status.active' : 'status.inactive')}`);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }

  return (
    <div className="flex flex-col gap-y-2">
      <CompanyProfileCard />
      <BranchesCard />

      <BusinessDivisionsCard
        units={units}
        canAdd={Boolean(mastersQuery.data)}
        isLoading={mastersQuery.isPending}
        isToggling={toggleMut.isPending}
        onAdd={openAddUnit}
        onEdit={(unit) => {
          setEditingUnit(unit);
          setUnitDrawerOpen(true);
        }}
        onToggleStatus={(unit) => void handleToggleStatus(unit)}
      />

      {mastersQuery.data && (
        <MasterCreateDrawer
          key={editingUnit?.id ?? (unitDrawerOpen ? 'new-unit' : 'closed')}
          isOpen={unitDrawerOpen}
          entity="units"
          data={mastersQuery.data}
          editRecord={editingUnit}
          onClose={() => {
            setUnitDrawerOpen(false);
            setEditingUnit(undefined);
          }}
        />
      )}
    </div>
  );
}
