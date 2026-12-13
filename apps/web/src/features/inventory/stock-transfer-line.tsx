import { Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isFractionalUom, qtyInputAttrs } from '@tezaccount/shared';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import type { WarehousesOverviewDto } from './warehouses.api';
import { onHandAt, previewTransfer } from './stock-transfer-math';

export interface TransferLine {
  key: string;
  productId: string;
  qty: string;
  serialNumber?: string;
}

export interface StockTransferLineProps {
  line: TransferLine;
  data: WarehousesOverviewDto;
  fromId: string;
  toId: string;
  canRemove: boolean;
  onChange: (next: TransferLine) => void;
  onRemove: () => void;
}

export function StockTransferLine({ line, data, fromId, toId, canRemove, onChange, onRemove }: StockTransferLineProps) {
  const { t } = useTranslation(['inventory', 'common']);
  const product = data.products.find((p) => p.id === line.productId);
  const baseUomCode = data.uoms.find((u) => u.id === product?.baseUomId)?.code;
  const qtyProps = qtyInputAttrs(isFractionalUom(baseUomCode));
  const showPreview = Boolean(line.productId && fromId && toId);
  const preview = previewTransfer(
    onHandAt(data.stockByLocation, line.productId, fromId),
    onHandAt(data.stockByLocation, line.productId, toId),
    Number(line.qty)
  );

  return (
    <div className="space-y-1.5 rounded-lg border border-ui-border-base p-3">
      <div className="grid grid-cols-[1fr_6rem_auto] items-end gap-2">
        <Select
          searchable
          clearable
          label={t('common:fields.product')}
          placeholder={t('drawers.transfer.productPlaceholder')}
          value={line.productId}
          onChange={(productId) => onChange({ ...line, productId, serialNumber: undefined })}
          options={data.products.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` }))}
        />
        <Input
          label={t('common:fields.quantity')}
          isMono
          type="number"
          min={qtyProps.min}
          step={qtyProps.step}
          inputMode={qtyProps.inputMode}
          value={line.qty}
          onChange={(e) => onChange({ ...line, qty: e.target.value })}
          required
        />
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
      {showPreview && (
        <p className="font-mono-num text-xs text-ui-fg-subtle">
          {t('drawers.transfer.preview', {
            fromBefore: preview.fromBefore,
            fromAfter: preview.fromAfter,
            toBefore: preview.toBefore,
            toAfter: preview.toAfter,
          })}
        </p>
      )}
      {showPreview && preview.exceedsAvailable && (
        <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
          {t('drawers.transfer.overQty', { available: preview.fromBefore })}
        </p>
      )}
    </div>
  );
}
