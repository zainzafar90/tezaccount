import { useMemo, useState, type FormEvent } from 'react';
import { Grid2x2Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button';
import { Select } from '../../components/ui/select';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import {
  buildMatrixGridLayout, collectMatrixPicks, type MatrixAdderMode, type MatrixLinePick,
} from './family-matrix-grid';
import { useProductFamilies } from './product-families.queries';
import { ProductFamilyMatrixGridView } from './product-family-matrix-grid-view';

export interface ProductFamilyMatrixAdderProps {
  mode: MatrixAdderMode;
  warehouseId?: string;
  disabled?: boolean;
  onAddRows: (picks: MatrixLinePick[]) => void;
}

function MatrixAdderDialogBody({
  mode, warehouseId, onClose, onAddRows,
}: ProductFamilyMatrixAdderProps & { onClose: () => void }) {
  const { t } = useTranslation(['masters', 'common']);
  const query = useProductFamilies(true, warehouseId);
  const [selectedFamilyId, setSelectedFamilyId] = useState('');
  const [sliceValue, setSliceValue] = useState('');
  const [qtyById, setQtyById] = useState<Record<string, string>>({});

  const families = useMemo(
    () => (query.data?.families ?? []).filter((f) => f.activeMemberCount > 0),
    [query.data?.families]
  );
  const activeFamily = families.find((f) => f.id === selectedFamilyId) ?? families[0];
  const layout = useMemo(
    () => (activeFamily ? buildMatrixGridLayout(activeFamily, sliceValue) : null),
    [activeFamily, sliceValue]
  );
  const picks = useMemo(
    () => (activeFamily ? collectMatrixPicks(activeFamily, qtyById) : []),
    [activeFamily, qtyById]
  );
  const totalUnits = picks.reduce((sum, item) => sum + item.qty, 0);
  const hasSerials = picks.some((item) => item.member.trackSerials);

  function handleFamilyChange(nextId: string) {
    setSelectedFamilyId(nextId);
    setSliceValue('');
    setQtyById({});
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();

    if (picks.length === 0) {
      return;
    }

    onAddRows(picks);
    onClose();
  }

  if (query.isPending) {
    return <p role="status" className="py-6 text-center text-xs text-ui-fg-subtle">{t('masters:page.loading')}</p>;
  }

  if (query.isError) {
    return <Button size="sm" variant="outline" onClick={() => void query.refetch()}>{t('masters:families.retry')}</Button>;
  }

  if (!activeFamily || !layout) {
    return <p className="py-6 text-center text-xs text-ui-fg-subtle">{t('masters:families.matrixEmpty')}</p>;
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Select
        compact
        searchable
        label={t('masters:families.matrixPickFamily')}
        value={activeFamily.id}
        onChange={handleFamilyChange}
        options={families.map((f) => ({
          value: f.id,
          label: `${f.name} (${f.options.map((o) => o.name).join(' × ')})`,
        }))}
      />

      <ProductFamilyMatrixGridView
        layout={layout}
        mode={mode}
        qtyById={qtyById}
        onQtyChange={(id, val) => setQtyById((prev) => ({ ...prev, [id]: val }))}
        onSliceChange={setSliceValue}
      />

      {hasSerials && (
        <p className="rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          {t('masters:families.matrixSerialNote')}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ui-border-base pt-3">
        <span className="font-mono-num text-xs text-ui-fg-subtle">
          {t('masters:families.matrixSummary', { lines: picks.length, units: totalUnits })}
        </span>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button type="submit" variant="primary" disabled={picks.length === 0}>
            {t('masters:families.matrixSubmit', { count: picks.length })}
          </Button>
        </div>
      </div>
    </form>
  );
}

export function ProductFamilyMatrixAdderButton({ mode, warehouseId, disabled, onAddRows }: ProductFamilyMatrixAdderProps) {
  const { t } = useTranslation('masters');
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button type="button" size="xs" variant="outline" disabled={disabled} className="shrink-0" onClick={() => setOpen(true)}>
        <Grid2x2Plus className="size-3.5" /> {t('families.matrixButton')}
      </Button>
      {open && (
        <SheetDialog isOpen size="xl" title={t('families.matrixTitle')} subtitle={t('families.matrixSubtitle')} onClose={() => setOpen(false)}>
          <MatrixAdderDialogBody mode={mode} warehouseId={warehouseId} onAddRows={onAddRows} onClose={() => setOpen(false)} />
        </SheetDialog>
      )}
    </>
  );
}
