import { Pencil, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader } from '../../components/ui/container';
import { RowActionMenu } from '../../components/ui/row-action-menu';
import {
  Table, TableActionsCell, TableActionsHeaderCell, TableBody, TableCell, TableEmptyRow, TableHead, TableHeaderCell, TableRow,
} from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import type { BusinessUnitMasterDto } from '../masters/masters.types';

export interface BusinessDivisionsCardProps {
  units: BusinessUnitMasterDto[];
  canAdd: boolean;
  isLoading: boolean;
  onAdd: () => void;
  onEdit: (unit: BusinessUnitMasterDto) => void;
}

export function BusinessDivisionsCard({ units, canAdd, isLoading, onAdd, onEdit }: BusinessDivisionsCardProps) {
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
              <TableActionsHeaderCell />
            </tr>
          </TableHead>
          <TableBody>
            {units.length === 0 && <TableEmptyRow colSpan={4}>{isLoading ? t('business.divisions.loading') : t('business.divisions.empty')}</TableEmptyRow>}
            {units.map((unit) => (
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
                <TableActionsCell>
                  <RowActionMenu groups={[[{ label: t('common:actions.edit'), icon: <Pencil />, onClick: () => onEdit(unit) }]]} />
                </TableActionsCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Container>
  );
}
