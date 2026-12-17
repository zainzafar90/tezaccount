import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { BadgePercent, Plus } from 'lucide-react';
import { minorToDecimalString, toMinor } from '@tezaccount/shared';
import { apiErrorMessage } from '../../app/api-error-message';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { BrandAssignment } from './brand-assignment';
import { useBrandMutation, useProductBrands, type ProductBrand } from './masters.queries';

type BrandFilterProps = { filter: string; selectedCount?: number; onFilter: (value: string) => void };

function rateLabel(rate?: number | null) {
  return rate == null ? '' : minorToDecimalString(BigInt(rate));
}

function BrandEditor({ current, onClose }: { current?: ProductBrand; onClose: () => void }) {
  const { t } = useTranslation(['masters', 'common']);
  const [name, setName] = useState(current?.name ?? '');
  const [rate, setRate] = useState(rateLabel(current?.commissionRateBps));
  const [status, setStatus] = useState<'active' | 'inactive'>(current?.status ?? 'active');
  const mutation = useBrandMutation();
  const invalid = rate !== '' && (!/^\d{1,3}(\.\d{1,2})?$/.test(rate) || toMinor(rate) > 10_000n);
  const disabled = invalid || mutation.isPending || !name.trim();

  async function submit(event: FormEvent) {
    event.preventDefault();

    if (disabled) {
      return;
    }

    const fields = { name: name.trim(), commissionRateBps: rate ? Number(toMinor(rate)) : null };

    try {
      if (await mutation.save(current ? { action: 'update', id: current.id, version: current.version, status, ...fields } : { action: 'create', ...fields })) {
        toast.success(t('brands.saved'));
        onClose();
      }
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  return (
    <form onSubmit={event => void submit(event)} className="space-y-4">
      <Input label={t('brands.name')} value={name} maxLength={120} onChange={event => setName(event.target.value)} required />
      <div className="space-y-1">
        <Input label={t('brands.rate')} inputMode="decimal" value={rate} onChange={event => setRate(event.target.value)} />
        <p className="text-xs leading-5 text-ui-fg-subtle">{t('brands.rateHelp')}</p>
        {invalid && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{t('brands.invalidRate')}</p>}
      </div>
      {current && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={status === 'inactive'} onChange={event => setStatus(event.target.checked ? 'inactive' : 'active')} />
          {t('brands.archive')}
        </label>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={mutation.isPending} onClick={onClose}>{t('common:actions.cancel')}</Button>
        <Button type="submit" disabled={disabled}>{t('common:actions.save')}</Button>
      </div>
    </form>
  );
}

function BrandDirectory({ filter, onFilter }: BrandFilterProps) {
  const { t } = useTranslation(['masters', 'common']);
  const [editing, setEditing] = useState<ProductBrand | 'new'>();
  const [search, setSearch] = useState('');
  const { data, isError, refetch } = useProductBrands();
  const rows = data?.brands.filter(row => row.name.toLowerCase().includes(search.trim().toLowerCase()));

  if (isError) {
    return <Button onClick={() => void refetch()}>{t('brands.retry')}</Button>;
  }

  if (!data || !rows) {
    return <p role="status">{t('page.loading')}</p>;
  }

  if (editing) {
    return <BrandEditor current={editing === 'new' ? undefined : editing} onClose={() => setEditing(undefined)} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Input aria-label={t('brands.search')} placeholder={t('brands.search')} value={search} onChange={e => setSearch(e.target.value)} />
        {data.canManage && (
          <Button size="sm" onClick={() => setEditing('new')}><Plus className="size-4" /> {t('brands.new')}</Button>
        )}
      </div>
      {filter && <Button size="sm" variant="outline" onClick={() => onFilter('')}>{t('brands.clear')}</Button>}
      {rows.length === 0 && <p className="text-sm text-ui-fg-subtle">{t('brands.empty')}</p>}
      <div className="max-h-64 divide-y divide-ui-border-base overflow-y-auto">
        {rows.map(row => (
          <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div className="min-w-0 text-sm">
              <p className="font-medium wrap-anywhere">{row.status === 'active' ? row.name : t('brands.archived', { name: row.name })}</p>
              {data.canManage && (
                <p className="text-ui-fg-subtle">
                  {row.status === 'active' && row.commissionRateBps != null ? rateLabel(row.commissionRateBps) + '%' : t('brands.inherit')}
                </p>
              )}
            </div>
            <div className="flex gap-2">
              <Button size="xs" variant="outline" onClick={() => onFilter(row.id)}>{t('brands.filter')}</Button>
              {data.canManage && (
                <Button size="xs" variant="outline" onClick={() => setEditing(row)}>{t('common:actions.edit')}</Button>
              )}
            </div>
          </div>
        ))}
      </div>
      {data.canAssign && data.brands.length > 0 && <BrandAssignment brands={data.brands} />}
    </div>
  );
}

export function ProductBrandsButton({ filter, selectedCount = 0, onFilter }: BrandFilterProps) {
  const { t } = useTranslation('masters');
  const [open, setOpen] = useState(false);
  const { data } = useProductBrands(Boolean(filter));
  const name = data?.brands.find(item => item.id === filter)?.name;
  const label = selectedCount > 1 ? t('page.brandsCount', { count: selectedCount }) : (name || t('brands.title'));

  function apply(value: string) {
    onFilter(value);
    setOpen(false);
  }

  return (
    <>
      <Button size="sm" variant={filter ? 'dark' : 'outline'} onClick={() => setOpen(true)}>
        <BadgePercent className="size-4" />
        <span className="max-w-36 truncate">{label}</span>
      </Button>
      {open && (
        <SheetDialog isOpen size="lg" title={t('brands.title')} subtitle={t('brands.subtitle')} onClose={() => setOpen(false)}>
          <BrandDirectory filter={filter} onFilter={apply} />
        </SheetDialog>
      )}
    </>
  );
}
