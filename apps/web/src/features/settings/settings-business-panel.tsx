import { useState } from 'react';
import { MasterCreateDrawer } from '../masters/master-create-drawer';
import { useMastersOverview } from '../masters/masters.queries';
import type { EditableMasterRecord } from '../masters/masters.types';
import { BranchesCard } from './branches-card';
import { BusinessDivisionsCard } from './business-divisions-card';
import { CompanyProfileCard } from './company-profile-card';

export function SettingsBusinessPanel() {
  const mastersQuery = useMastersOverview();
  const [unitDrawerOpen, setUnitDrawerOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState<EditableMasterRecord | undefined>(undefined);

  const units = mastersQuery.data?.businessUnits ?? [];

  function openAddUnit() {
    setEditingUnit(undefined);
    setUnitDrawerOpen(true);
  }

  return (
    <div className="flex flex-col gap-y-2">
      <CompanyProfileCard />
      <BranchesCard />

      <BusinessDivisionsCard
        units={units}
        canAdd={Boolean(mastersQuery.data)}
        isLoading={mastersQuery.isPending}
        onAdd={openAddUnit}
        onEdit={(unit) => {
          setEditingUnit(unit);
          setUnitDrawerOpen(true);
        }}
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
