import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import type { BillExpRow } from './supplier-bill-lines-section';

const ASSET_CATEGORIES = ['Equipment', 'Vehicles', 'Furniture & Fixtures', 'Computers & IT', 'Machinery', 'Buildings'].map(
  (c) => ({ value: c, label: c })
);

const METHOD_OPTIONS = [{ value: 'slm', label: 'Straight-Line (SLM)' }, { value: 'wdv', label: 'Written-Down (WDV)' }];

export interface SupplierBillAssetFieldsProps {
  row: BillExpRow;
  onChange: (patch: Partial<BillExpRow>) => void;
}

export function SupplierBillAssetFields({ row, onChange }: SupplierBillAssetFieldsProps) {
  return (
    <div className="grid min-w-[560px] grid-cols-5 gap-2 rounded-lg bg-ui-bg-subtle p-3">
      <Input label="Asset Code" placeholder="e.g. FA-010" value={row.assetCode ?? ''} onChange={(e) => onChange({ assetCode: e.target.value })} isMono />
      <Select label="Category" value={row.assetCategory ?? 'Equipment'} options={ASSET_CATEGORIES} onChange={(assetCategory) => onChange({ assetCategory })} />
      <Input label="Life (Months)" type="number" min={1} max={600} value={row.usefulLifeMonths ?? '60'} onChange={(e) => onChange({ usefulLifeMonths: e.target.value })} isMono />
      <Select
        label="Method"
        value={row.depreciationMethod ?? 'slm'}
        options={METHOD_OPTIONS}
        onChange={(v) => onChange({ depreciationMethod: v as 'slm' | 'wdv', wdvRatePct: v === 'wdv' ? (row.wdvRatePct || '20') : '' })}
      />
      {row.depreciationMethod === 'wdv' && (
        <Input label="WDV % / yr" type="number" min={0.01} max={100} step="0.01" placeholder="20" value={row.wdvRatePct ?? ''} onChange={(e) => onChange({ wdvRatePct: e.target.value })} isMono />
      )}
    </div>
  );
}
