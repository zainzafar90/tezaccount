import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import type { ReportColumn, ReportRunResult } from './reports.types';

type ReportRow = ReportRunResult['rows'][number];

export interface ReportRowDetailProps {
  title: string;
  columns: ReportColumn[];
  row: ReportRow;
  position: number;
  total: number;
  label: (column: ReportColumn) => string;
  render: (column: ReportColumn, row: ReportRow) => ReactNode;
  onInspect: (index: number) => void;
  onClose: () => void;
}

export function ReportRowDetail({ title, columns, row, position, total, label, render, onInspect, onClose }: ReportRowDetailProps) {
  const { t } = useTranslation('reports');
  const { t: ui } = useTranslation('ui');

  return (
    <SheetDialog
      isOpen size="md" layout="page" title={title} onClose={onClose}
      subtitle={t('result.rowNumber', { number: position + 1, total })}
    >
      <dl className="min-h-0 flex-1 divide-y divide-ui-border-base overflow-y-auto">
        {columns.map(column => (
          <div key={column.key} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 text-base">
            <dt className="text-ui-fg-subtle">{label(column)}</dt>
            <dd className="min-w-0 font-medium wrap-anywhere text-ui-fg-base">
              {render(column, row)}
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 grid shrink-0 grid-cols-2 gap-3">
        <Button variant="outline" className="min-h-12" disabled={position === 0} onClick={() => onInspect(position - 1)}>
          <ChevronLeft className="size-4 rtl:rotate-180" /> {ui('pagination.previous')}
        </Button>
        <Button variant="outline" className="min-h-12" disabled={position === total - 1} onClick={() => onInspect(position + 1)}>
          {ui('pagination.next')} <ChevronRight className="size-4 rtl:rotate-180" />
        </Button>
      </div>
    </SheetDialog>
  );
}
