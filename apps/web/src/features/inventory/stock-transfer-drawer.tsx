import { useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { isFractionalUom, qtyInputAttrs } from '@tezaccount/shared';
import { apiErrorMessage } from '../../app/api-error-message';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { usePostingForm } from '../../components/ui/use-posting-form';
import { mergeMatrixRows, type MatrixLinePick } from '../masters/family-matrix-grid';
import { ProductFamilyMatrixAdderButton } from '../masters/product-family-matrix-adder';
import { attemptFor, exceedsCombinedStock, onHandAt, previewTransfer, type TransferAttempts, type TransferLine } from './stock-transfer-plan';
import type { WarehousesOverviewDto } from './warehouses.api';
import { useWarehouseMutations, useWarehousesOverview } from './warehouses.queries';

export interface StockTransferDrawerProps {
  isOpen: boolean;
  initialProductId?: string;
  onClose: () => void;
}

interface StockTransferLineProps {
  line: TransferLine;
  data: WarehousesOverviewDto;
  fromId: string;
  toId: string;
  canRemove: boolean;
  onChange: (next: TransferLine) => void;
  onRemove: () => void;
}

function newLine(productId = ''): TransferLine {
  return { key: crypto.randomUUID(), productId, qty: '1' };
}

function StockTransferLine({ line, data, fromId, toId, canRemove, onChange, onRemove }: StockTransferLineProps) {
  const { t } = useTranslation(['inventory', 'common']);
  const product = data.products.find((p) => p.id === line.productId);
  const qtyProps = qtyInputAttrs(isFractionalUom(data.uoms.find((u) => u.id === product?.baseUomId)?.code));
  const showPreview = Boolean(line.productId && fromId && toId);
  const { exceedsAvailable, ...preview } = previewTransfer(
    onHandAt(data.stockByLocation, line.productId, fromId),
    onHandAt(data.stockByLocation, line.productId, toId),
    Number(line.qty)
  );

  return (
    <div className="space-y-1.5 rounded-lg border border-ui-border-base p-3">
      <div className="grid grid-cols-[1fr_6rem_auto] items-end gap-2">
        <Select searchable clearable label={t('common:fields.product')} placeholder={t('drawers.transfer.productPlaceholder')}
          value={line.productId} onChange={(productId) => onChange({ ...line, productId, serialNumber: undefined })}
          options={data.products.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` }))} />
        <Input label={t('common:fields.quantity')} isMono type="number" min={qtyProps.min} step={qtyProps.step} inputMode={qtyProps.inputMode}
          value={line.qty} onChange={(e) => onChange({ ...line, qty: e.target.value })} required />
        {canRemove && (
          <div className="flex h-10 items-center sm:h-8">
            <Button type="button" size="xs" variant="ghost" aria-label={t('drawers.transfer.removeLine')} onClick={onRemove}>
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        )}
      </div>
      <Input label={t('history.serial')} value={line.serialNumber ?? ''} maxLength={120}
        onChange={e => onChange({ ...line, serialNumber: e.target.value })} />
      {showPreview && <p className="font-mono-num text-xs text-ui-fg-subtle">{t('drawers.transfer.preview', preview)}</p>}
      {showPreview && exceedsAvailable && (
        <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
          {t('drawers.transfer.overQty', { available: preview.fromBefore })}
        </p>
      )}
    </div>
  );
}

export function StockTransferDrawer({ isOpen, initialProductId, onClose }: StockTransferDrawerProps) {
  const { t } = useTranslation(['inventory', 'common']);
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<TransferLine[]>(() => [newLine(initialProductId)]);
  const [isPosting, setIsPosting] = useState(false);
  const { transferStock } = useWarehouseMutations();
  const { data } = useWarehousesOverview();
  const locations = (data?.warehouses ?? []).filter((w) => w.status === 'active' && w.warehouseType !== 'quarantine_claim');
  const options = locations.map((w) => ({ value: w.id, label: `${w.code} — ${w.name}` }));
  const attempts = useRef<TransferAttempts>(new Map());
  const hasOverQty = Boolean(data && exceedsCombinedStock(lines, data.stockByLocation, fromId, attempts.current));
  const isReady = Boolean(fromId && toId && fromId !== toId) && lines.every((l) => l.productId && Number(l.qty) > 0) && !hasOverQty;
  const isLocked = attempts.current.size > 0;

  function unlessLocked(apply: () => void) {
    if (isLocked) {
      return;
    }

    apply();
  }

  async function postLines() {
    if (!data || !isReady || isPosting) {
      return;
    }

    setIsPosting(true);

    try {
      for (const line of lines) {
        const res = await transferStock.mutateAsync(attemptFor(attempts.current, line, { today: data.today, fromId, toId, notes }));

        attempts.current.delete(line.key);
        setLines((prev) => prev.filter((l) => l.key !== line.key));
        toast.success(t('drawers.transfer.toast.transferred', { count: res.transfer.qtyBase, number: res.transfer.transferNumber }));
      }

      onClose();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      setIsPosting(false);
    }
  }

  const { formProps, postButtonProps } = usePostingForm(() => postLines());

  return (
    <SheetDialog isOpen={isOpen} onClose={onClose} title={t('drawers.transfer.title')} subtitle={t('drawers.transfer.subtitle')}>
      {!data ? (
        <p className="py-6 text-center text-sm text-ui-fg-muted">{t('warehouses.loading')}</p>
      ) : (
        <form className="space-y-4" {...formProps}>
          <div className="grid grid-cols-2 gap-3">
            <Select label={t('drawers.transfer.from')} placeholder={t('drawers.transfer.pickLocation')} value={fromId}
              onChange={(v) => unlessLocked(() => setFromId(v))} options={options} />
            <Select label={t('drawers.transfer.to')} placeholder={t('drawers.transfer.pickLocation')} value={toId}
              onChange={(v) => unlessLocked(() => setToId(v))} options={options.filter((o) => o.value !== fromId)} />
          </div>
          {lines.map((line) => (
            <StockTransferLine key={line.key} line={line} data={data} fromId={fromId} toId={toId} canRemove={lines.length > 1}
              onChange={(next) => unlessLocked(() => setLines((prev) => prev.map((l) => (l.key === line.key ? next : l))))}
              onRemove={() => unlessLocked(() => setLines((prev) => prev.filter((l) => l.key !== line.key)))}
            />
          ))}
          {isLocked && <p className="rounded-lg bg-amber-500/10 p-2 text-xs text-amber-800 dark:text-amber-300">{t('drawers.transfer.pendingRetry')}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="xs" variant="outline" disabled={isLocked} onClick={() => setLines((prev) => [...prev, newLine()])}>
              <Plus className="size-3" /> {t('drawers.transfer.addProduct')}
            </Button>
            <ProductFamilyMatrixAdderButton
              mode="transfer"
              warehouseId={fromId || undefined}
              disabled={isLocked}
              onAddRows={(picks: MatrixLinePick[]) =>
                unlessLocked(() =>
                  setLines((prev) =>
                    mergeMatrixRows(
                      prev,
                      picks,
                      (pick) => ({ key: crypto.randomUUID(), productId: pick.member.id, qty: String(pick.qty) }),
                      (row) => !row.productId
                    )
                  )
                )}
            />
          </div>
          <Input label={t('common:fields.notes')} value={notes} onChange={(e) => unlessLocked(() => setNotes(e.target.value))} placeholder={t('drawers.transfer.notesPlaceholder')} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>{t('common:actions.cancel')}</Button>
            <Button {...postButtonProps} disabled={!isReady || isPosting}>
              {isPosting ? t('common:states.posting') : t('drawers.transfer.post')}
            </Button>
          </div>
        </form>
      )}
    </SheetDialog>
  );
}
