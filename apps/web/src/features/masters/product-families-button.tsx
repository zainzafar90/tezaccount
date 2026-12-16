import { useState } from 'react';
import { Copy, Layers, Link2, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import type { MastersOverviewDto } from './masters.types';
import { useProductFamilies, type ProductFamilyDto } from './product-families.queries';
import { ProductFamilyDetail } from './product-family-detail';
import { ProductFamilyGenerator } from './product-family-generator';
import { ProductFamilyGroupForm } from './product-family-group-form';

type FamilyView =
  | { kind: 'list' }
  | { kind: 'generate'; seedFamily?: ProductFamilyDto }
  | { kind: 'group' }
  | { kind: 'detail'; familyId: string };

export interface ProductFamiliesButtonProps {
  data: MastersOverviewDto;
  filter: string;
  onFilter: (familyId: string) => void;
}

function FamiliesDrawerBody({ data, filter, onFilter }: ProductFamiliesButtonProps) {
  const { t } = useTranslation('masters');
  const [view, setView] = useState<FamilyView>({ kind: 'list' });
  const [search, setSearch] = useState('');
  const { data: result, isError, refetch } = useProductFamilies(true);

  if (isError) {
    return <Button onClick={() => void refetch()}>{t('families.retry')}</Button>;
  }

  if (!result) {
    return <p role="status" className="text-xs text-ui-fg-subtle">{t('page.loading')}</p>;
  }

  if (view.kind === 'generate') {
    return (
      <ProductFamilyGenerator
        data={data}
        families={result.families}
        seedFamily={view.seedFamily}
        onCancel={() => setView({ kind: 'list' })}
        onCreated={() => setView({ kind: 'list' })}
      />
    );
  }

  if (view.kind === 'group') {
    return (
      <ProductFamilyGroupForm
        data={data}
        onCancel={() => setView({ kind: 'list' })}
        onGrouped={() => setView({ kind: 'list' })}
      />
    );
  }

  if (view.kind === 'detail') {
    const active = result.families.find((f) => f.id === view.familyId);

    if (!active) {
      return <Button size="sm" variant="outline" onClick={() => setView({ kind: 'list' })}>{t('families.backToList')}</Button>;
    }

    return (
      <ProductFamilyDetail
        family={active}
        canManage={result.canManage}
        onBack={() => setView({ kind: 'list' })}
        onUngrouped={() => {
          if (filter === active.id) {
            onFilter('');
          }

          setView({ kind: 'list' });
        }}
      />
    );
  }

  const q = search.trim().toLowerCase();
  const rows = result.families.filter((f) => !q || f.name.toLowerCase().includes(q));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex-1 sm:max-w-xs">
          <Input aria-label={t('families.search')} placeholder={t('families.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {result.canManage && (
            <Button size="sm" variant="outline" onClick={() => setView({ kind: 'group' })}>
              <Link2 className="size-4" /> {t('families.groupExisting')}
            </Button>
          )}
          {result.canCreate && (
            <Button size="sm" variant="primary" onClick={() => setView({ kind: 'generate' })}>
              <Plus className="size-4" /> {t('families.new')}
            </Button>
          )}
        </div>
      </div>

      {filter && (
        <Button size="xs" variant="outline" onClick={() => onFilter('')}>{t('families.clearFilter')}</Button>
      )}

      {rows.length === 0 ? (
        <p className="py-6 text-center text-xs text-ui-fg-subtle">{t('families.empty')}</p>
      ) : (
        <div className="divide-y divide-ui-border-base rounded-lg border border-ui-border-base bg-ui-bg-base">
          {rows.map((fam) => (
            <div key={fam.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-ui-fg-base">{fam.name}</p>
                  <span className="text-xs text-ui-fg-subtle">{t('families.memberCount', { count: fam.memberCount })}</span>
                </div>
                <p className="text-xs text-ui-fg-subtle">
                  {fam.options.map((o) => `${o.name}: ${o.values.join(', ')}`).join(' · ')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button size="xs" variant="outline" onClick={() => onFilter(fam.id)}>{t('families.viewProducts')}</Button>
                {result.canCreate && (
                  <Button size="xs" variant="outline" onClick={() => setView({ kind: 'generate', seedFamily: fam })}>
                    <Copy className="size-3.5" /> {t('families.copyOptions')}
                  </Button>
                )}
                <Button size="xs" variant="outline" onClick={() => setView({ kind: 'detail', familyId: fam.id })}>{t('families.manage')}</Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ProductFamiliesButton({ data, filter, onFilter }: ProductFamiliesButtonProps) {
  const { t } = useTranslation('masters');
  const [open, setOpen] = useState(false);
  const { data: list } = useProductFamilies(Boolean(filter));
  const activeName = list?.families.find((f) => f.id === filter)?.name;

  function applyFilter(value: string) {
    onFilter(value);
    setOpen(false);
  }

  return (
    <>
      <Button size="sm" variant={filter ? 'dark' : 'outline'} onClick={() => setOpen(true)}>
        <Layers className="size-4" />
        <span className="max-w-36 truncate">{activeName || t('families.title')}</span>
      </Button>
      {open && (
        <SheetDialog isOpen size="xl" title={t('families.title')} subtitle={t('families.subtitle')} onClose={() => setOpen(false)}>
          <FamiliesDrawerBody data={data} filter={filter} onFilter={applyFilter} />
        </SheetDialog>
      )}
    </>
  );
}
