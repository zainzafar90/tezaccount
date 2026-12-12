import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { assignProductBrandSchema } from '@tezaccount/shared';
import { apiErrorMessage } from '../../app/api-error-message';
import { Button } from '../../components/ui/button';
import { Select } from '../../components/ui/select';
import { useBrandMutation, type ProductBrand } from './product-brands.queries';

export function BrandAssignment({ brands }: { brands: ProductBrand[] }) {
  const { t } = useTranslation('masters');
  const [selected, setSelected] = useState('');
  const [text, setText] = useState('');
  const [reading, setReading] = useState(false);
  const mutation = useBrandMutation();
  const busy = mutation.isPending || reading;
  const codes = text.split(/\r?\n/).map(code => code.trim()).filter(Boolean);
  const brand = brands.find(b => b.active && b.id === selected);
  const remove = selected === 'remove';
  const input = assignProductBrandSchema.safeParse({ brandId: remove ? null : brand?.id, codes });

  async function read(file: File) {
    setReading(true);
    setText('');

    try {
      const { readAssignmentCodes } = await import('./brand-assignment-workbook');

      setText((await readAssignmentCodes(file)).join('\n'));
    } catch {
      toast.error(t('brands.invalidFile'));
    } finally {
      setReading(false);
    }
  }

  async function assign() {
    if (busy || !input.success) {
      return;
    }

    try {
      if (!await mutation.save(input.data)) {
        return;
      }

      toast.success(t('brands.assigned', { count: codes.length }));
      setText('');
      setSelected('');
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-zinc-200 p-4 dark:border-zinc-700">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{t('brands.bulk')}</h3>
        <a className="text-sm font-medium text-emerald-800 underline dark:text-emerald-300" href="/api/masters/brands/export" download>
          {t('brands.excel')}
        </a>
      </div>
      <p className="text-xs leading-5 text-zinc-600 dark:text-zinc-300">{t('brands.help')}</p>
      <input
        aria-label={t('brands.import')}
        type="file"
        disabled={busy}
        accept=".xlsx"
        className="block w-full text-sm file:me-2 file:rounded file:bg-zinc-100 file:px-2 file:py-1 dark:file:bg-zinc-800"
        onChange={event => {
          const file = event.target.files?.[0];

          event.target.value = '';

          if (file) {
            void read(file);
          }
        }}
      />
      <label className="block text-sm font-medium">
        {t('brands.codes')}
        <textarea
          value={text}
          disabled={busy}
          onChange={event => setText(event.target.value)}
          rows={3}
          className="mt-1 block w-full rounded-lg border border-zinc-300 bg-transparent p-2 font-mono dark:border-zinc-600"
        />
      </label>
      <Select
        value={selected}
        onChange={setSelected}
        disabled={busy}
        label={t('brands.destination')}
        placeholder={t('brands.choose')}
        options={[
          ...brands.filter(b => b.active).map(b => ({ label: b.name, value: b.id })),
          { label: t('brands.remove'), value: 'remove' },
        ]}
      />
      {codes.length > 0 && !input.success && selected && <p role="alert">{t('brands.invalidCodes')}</p>}
      <Button type="button" variant={remove ? 'danger' : 'primary'} disabled={busy || !input.success} onClick={() => void assign()}>
        {t('brands.apply', { count: codes.length })}
      </Button>
    </section>
  );
}
