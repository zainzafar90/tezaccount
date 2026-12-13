import { useTranslation } from 'react-i18next';
import { TableCell, TableRow } from '../../components/ui/table';
import type { ManufacturingOverviewDto } from './manufacturing.api';

export function AssemblyRow({ job, unitCost }: { unitCost: string; job: ManufacturingOverviewDto['assemblyJobs'][number] }) {
  const { t } = useTranslation('manufacturing');

  return (
    <TableRow>
      <TableCell className="font-mono-num">
        <p className="font-medium text-ui-fg-base">{job.jobNumber}</p>
        <p>{job.jobDate}</p>
      </TableCell>
      <TableCell className="max-w-xs whitespace-normal break-words">
        <p className="font-medium text-ui-fg-base">{job.finishedProductName}</p>
        <p>{[job.warehouseName, job.lotCode].filter(Boolean).join(' · ')}</p>
        {job.notes && <p>{job.notes}</p>}
      </TableCell>
      <TableCell isNumeric>
        <p className="text-ui-fg-base">{job.qtyProduced}</p>
        {job.actualWastageQty > 0 && <p>{t('bom.wasted', { qty: job.actualWastageQty })}</p>}
      </TableCell>
      <TableCell isNumeric className="font-medium text-ui-fg-base">{unitCost}</TableCell>
    </TableRow>
  );
}
