import type { ChequeFormat } from '@tezaccount/shared';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Select } from '../../../components/ui/select';
import { parseFormatFile, type ChequeField } from './cheque-layout';

interface FormatProps {
  format: ChequeFormat;
  onChange: (value: ChequeFormat) => void;
}

function measurement(label: string, value: number, change: (n: number) => void) {
  return (
    <Input
      label={label} type="number" step="0.1" value={Number.isFinite(value) ? value : ''}
      onChange={e => change(e.currentTarget.valueAsNumber)}
    />
  );
}

function toggle(label: string, value: boolean, change: (checked: boolean) => void) {
  return (
    <label className="inline-flex items-center gap-2 text-sm text-ui-fg-base">
      <input type="checkbox" checked={value} onChange={e => change(e.target.checked)} className="size-4 accent-emerald-600" />
      {label}
    </label>
  );
}

export function ChequeFormatFields({ format, onChange }: FormatProps) {
  const { t } = useTranslation('banking');
  const [key, setKey] = useState<ChequeField>('date');
  const f = format.fields[key];

  function patch(value: Partial<typeof f>) {
    onChange({ ...format, fields: { ...format.fields, [key]: { ...f, ...value } } });
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {measurement(t('printing.width'), format.width, width => onChange({ ...format, width }))}
        {measurement(t('printing.height'), format.height, height => onChange({ ...format, height }))}
        {measurement(t('printing.offsetX'), format.offsetX, offsetX => onChange({ ...format, offsetX }))}
        {measurement(t('printing.offsetY'), format.offsetY, offsetY => onChange({ ...format, offsetY }))}
      </div>
      <div className="grid grid-cols-2 gap-3 border-t border-ui-border-base pt-4 md:grid-cols-4">
        <Select
          label={t('printing.field')} value={key} onChange={v => setKey(v as ChequeField)} options={[
            { value: 'date', label: t('drawer.chequeDate') }, { value: 'payee', label: t('printing.payee') },
            { value: 'amount', label: t('printing.figures') }, { value: 'words', label: t('printing.words') },
            { value: 'crossing', label: t('printing.crossing') }, { value: 'number', label: t('drawer.chequeNumber') },
          ]}
        />
        {measurement(t('printing.start'), f.x, x => patch({ x }))}
        {measurement(t('printing.baseline'), f.y, y => patch({ y }))}
        {measurement(t('printing.fieldWidth'), f.width, width => patch({ width }))}
        {measurement(t('printing.points'), f.size, size => patch({ size }))}
        {measurement(t('printing.rotation'), f.rotation, rotation => patch({ rotation }))}
        <Select
          label={t('printing.alignment')} value={f.align} onChange={v => patch({ align: v as typeof f.align })} options={[
            { value: 'start', label: t('printing.left') }, { value: 'middle', label: t('printing.center') },
            { value: 'end', label: t('printing.right') },
          ]}
        />
        <div className="flex flex-col justify-end gap-1">
          {toggle(t('printing.bold'), f.bold, bold => patch({ bold }))}
          {key === 'number' && toggle(t('printing.enabled'), f.enabled, enabled => patch({ enabled }))}
        </div>
      </div>
      <div className="grid grid-cols-2 items-end gap-3 md:grid-cols-4">
        <Select
          label={t('printing.dateStyle')} value={format.dateStyle} onChange={v => onChange({ ...format, dateStyle: v as ChequeFormat['dateStyle'] })}
          options={[
            { value: 'boxed', label: t('printing.boxes') }, { value: 'slash', label: 'DD/MM/YYYY' }, { value: 'dash', label: 'DD-MM-YYYY' },
          ]}
        />
        {format.dateStyle === 'boxed' && measurement(t('printing.pitch'), format.pitch, pitch => onChange({ ...format, pitch }))}
        {toggle(t('printing.stars'), format.stars, stars => onChange({ ...format, stars }))}
        {toggle(t('printing.crossing'), format.fields.crossing.enabled, enabled => onChange({
          ...format, fields: { ...format.fields, crossing: { ...format.fields.crossing, enabled } },
        }))}
      </div>
    </div>
  );
}

interface FilesProps {
  saved?: ChequeFormat;
  onImport: (item: ChequeFormat) => void;
  onDelete: (name: string) => void;
}

export function ChequeFormatFiles({ saved, onImport, onDelete }: FilesProps) {
  const { t } = useTranslation(['banking', 'common']);
  const picker = useRef<HTMLInputElement>(null);
  const [deleting, setDeleting] = useState<string>();
  const [reading, setReading] = useState(false);
  const confirming = saved && deleting === saved.name;

  function download() {
    if (!saved) {
      return;
    }

    const link = document.createElement('a');

    link.href = 'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(saved, null, 2));
    link.download = 'cheque-format-' + saved.name.replace(/[^\p{L}\p{N}_-]+/gu, '-') + '.json';
    link.click();
  }

  async function importFile(file: File) {
    setReading(true);
    setDeleting(undefined);

    try {
      const parsed = file.size <= 16384 && parseFormatFile(await file.text());

      if (!parsed) {
        toast.error(t('printing.invalidFile'));

        return;
      }

      onImport(parsed);
      toast.success(t('printing.imported'));
    } catch {
      toast.error(t('printing.invalidFile'));
    } finally {
      setReading(false);
    }
  }

  return (
    <div className="space-y-2">
      <p className="text-xs text-ui-fg-subtle">{t('printing.filesHint')}</p>
      <input type="file" hidden ref={picker} accept="application/json,.json"
        onChange={e => {
          const file = e.currentTarget.files?.[0];

          e.currentTarget.value = '';

          if (file) {
            void importFile(file);
          }
        }} />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="xs" onClick={() => picker.current?.click()} disabled={reading}>{t('printing.importFile')}</Button>
        {saved && (
          <>
            <Button size="xs" onClick={download}>{t('printing.exportFile')}</Button>
            <Button size="xs" variant="dangerOutline" onClick={() => setDeleting(saved.name)}>
              {t('printing.remove')}
            </Button>
          </>
        )}
      </div>
      {confirming && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="wrap-anywhere">{t('printing.removePrompt', { name: saved.name })}</span>
          <Button size="xs" onClick={() => setDeleting(undefined)}>{t('common:actions.cancel')}</Button>
          <Button size="xs" variant="danger" onClick={() => {
            setDeleting(undefined);
            onDelete(saved.name);
          }}>{t('printing.removeConfirm')}</Button>
        </div>
      )}
    </div>
  );
}
