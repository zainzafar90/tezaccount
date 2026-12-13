import { ArrowRightLeft, Boxes, PackagePlus, Printer, SlidersHorizontal, Warehouse } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { ActionMenu } from '../../components/ui/action-menu';
import { Button } from '../../components/ui/button';
import { ContainerHeader } from '../../components/ui/container';
import type { InventoryExtraDrawerKind } from './stock-adjustment-drawer';
import type { WarehouseDrawerKind } from './warehouse-action-drawer';

export type WarehousesViewTab = 'warehouses' | 'adjustments' | 'barcodes';

export interface WarehousesPageHeaderProps {
  tab: WarehousesViewTab;
  subtitle: string;
  primaryDisabled: boolean;
  onPrimary: () => void;
  onTransfer: () => void;
  onExtra: (kind: InventoryExtraDrawerKind) => void;
  onDrawer: (kind: WarehouseDrawerKind) => void;
}

const VIEW_TITLES: Record<WarehousesViewTab, ParseKeys<'inventory'>> = {
  warehouses: 'warehouses.titles.warehouses',
  adjustments: 'warehouses.titles.adjustments',
  barcodes: 'warehouses.titles.barcodes',
};
const PRIMARY_LABELS: Record<WarehousesViewTab, ParseKeys<'inventory'>> = {
  warehouses: 'warehouses.primary.warehouses',
  adjustments: 'warehouses.primary.adjustments',
  barcodes: 'warehouses.primary.barcodes',
};

export function WarehousesPageHeader({
  tab, subtitle, primaryDisabled, onPrimary, onTransfer, onExtra, onDrawer,
}: WarehousesPageHeaderProps) {
  const { t } = useTranslation('inventory');

  return (
    <ContainerHeader
      level="h1"
      title={t(VIEW_TITLES[tab])}
      subtitle={subtitle}
      actions={(
        <>
          <ActionMenu
            label={t('warehouses.more')}
            items={[
              { label: t('warehouses.menu.stockAdjustment'), icon: <SlidersHorizontal />, onClick: () => onExtra('adjustment') },
              { label: t('warehouses.menu.transferStock'), icon: <ArrowRightLeft />, onClick: onTransfer },
              { label: t('warehouses.menu.newWarehouse'), icon: <Warehouse />, onClick: () => onDrawer('warehouse') },
              { label: t('warehouses.menu.packSize'), icon: <Boxes />, onClick: () => onExtra('product_uom') },
              { label: t('warehouses.menu.addUom'), icon: <PackagePlus />, onClick: () => onDrawer('uom') },
            ]}
          />
          <Button size="sm" variant="primary" onClick={onPrimary} disabled={primaryDisabled}>
            {tab === 'barcodes' ? <Printer className="size-4" /> : <SlidersHorizontal className="size-4" />}
            <span>{t(PRIMARY_LABELS[tab])}</span>
          </Button>
        </>
      )}
    />
  );
}
