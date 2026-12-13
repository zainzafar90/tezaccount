import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Columns3, RotateCcw } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import { SortableHeader, type SortDir } from '../../components/ui/sortable-header';
import { Switch } from '../../components/ui/switch';
import { DEFAULT_COLUMN_MIN_PX, DEFAULT_COLUMN_WEIGHTS } from './register-column-defaults';
import { useRegisterFields, type RegisterField } from './register-fields';
import { useViewPreference } from './use-view-preference';
import {
  MAX_COLUMN_WIDTH, MAX_VIEW_NAME, MIN_COLUMN_WIDTH, readColumns, type ColumnSetting, type ColumnSettings, type Register,
} from './view-preferences';

interface SortProps {
  sortBy?: string;
  sortDir?: SortDir;
  onSort?: (key: string) => void;
  hideCost?: boolean;
}

interface EditorProps {
  fields: RegisterField[];
  visible: number;
  saved: ColumnSettings;
  onSave: (next: ColumnSettings) => boolean;
  disabled: boolean;
  scope: string;
  raw: string | null;
}

function ColumnEditor({ fields, visible, saved, onSave, disabled, scope, raw }: EditorProps) {
  const { t } = useTranslation(['ui', 'common']);
  const [edit, setEdit] = useState<{ scope: string; raw: string | null; draft: ColumnSettings } | null>(null);
  const open = edit?.scope === scope;
  const draft = open ? edit.draft : saved;
  const stale = open && raw !== edit.raw;
  const empty = fields.every(field => !field.required && draft[field.key]?.hidden);

  function setDraft(value: ColumnSettings) {
    if (edit) {
      setEdit({ ...edit, draft: value });
    }
  }

  function change(key: string, patch: ColumnSetting) {
    setDraft({ ...draft, [key]: { ...draft[key], ...patch } });
  }

  function submit(e: FormEvent) {
    e.preventDefault();

    if (open && !stale && !empty && onSave(readColumns(draft))) {
      setEdit(null);
    }
  }

  return (
    <div className="flex justify-end">
      <Button size="xs" disabled={disabled} onClick={() => setEdit({ scope, raw, draft: saved })}>
        <Columns3 className="size-3.5 text-[var(--ui-fg-muted)]" />
        <span>{t('views.title')}</span>
        <span className="font-mono-num text-[var(--ui-fg-muted)]">{t('views.visible', { visible, total: fields.length })}</span>
      </Button>
      <SheetDialog isOpen={open} onClose={() => setEdit(null)} title={t('views.title')} subtitle={t('views.local')} size="md">
        <form onSubmit={submit} className="space-y-4">
          <p className="text-xs text-[var(--ui-fg-muted)]">{t('views.widthHint', { min: MIN_COLUMN_WIDTH, max: MAX_COLUMN_WIDTH })}</p>
          {fields.map(({ key, label, required }) => (
            <fieldset key={key} className="space-y-1.5">
              <label className="flex cursor-pointer items-center justify-between gap-2 text-xs font-medium text-[var(--ui-fg-base)]">
                {label}
                <Switch ariaLabel={t('views.show', { label })} disabled={required} checked={!draft[key]?.hidden} onChange={checked => change(key, { hidden: !checked })} />
              </label>
              {!draft[key]?.hidden && (
                <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
                  <Input aria-label={t('views.label', { label })} placeholder={label} maxLength={MAX_VIEW_NAME}
                    value={draft[key]?.label ?? ''} onChange={e => change(key, { label: e.target.value })} />
                  <Input type="number" aria-label={t('views.width', { label })} placeholder={t('views.auto')} isMono
                    min={MIN_COLUMN_WIDTH} max={MAX_COLUMN_WIDTH} value={draft[key]?.width ?? ''}
                    onChange={e => change(key, { width: e.target.value ? e.target.valueAsNumber : undefined })} />
                </div>
              )}
            </fieldset>
          ))}
          {empty && <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">{t('views.minimum')}</p>}
          {stale && <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">{t('views.stale')}</p>}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--ui-border-base)] pt-3">
            <Button size="sm" variant="ghost" className="me-auto" onClick={() => setDraft({})}>
              <RotateCcw className="size-3.5" /> {t('views.reset')}
            </Button>
            <Button size="sm" onClick={() => setEdit(null)}>{t('common:actions.cancel')}</Button>
            <Button size="sm" variant="primary" type="submit" disabled={empty || stale}>{t('common:actions.save')}</Button>
          </div>
        </form>
      </SheetDialog>
    </div>
  );
}

export function useColumnLayout(surface: Register, fields: RegisterField[]) {
  const { value, save, ready, key, raw } = useViewPreference(surface, readColumns);
  const scope = key + ':' + fields.map(field => field.key).join(',');
  const settings = fields.every(field => !field.required && value[field.key]?.hidden) ? {} : { ...value };

  for (const field of fields) {
    if (field.required && settings[field.key]?.hidden) {
      settings[field.key] = { ...settings[field.key], hidden: false };
    }
  }

  const visible = fields.filter(field => !settings[field.key]?.hidden);

  return {
    settings, visible,
    editor: <ColumnEditor fields={fields} saved={settings} visible={visible.length} onSave={save} disabled={!ready} scope={scope} raw={raw} />,
  };
}

export function useRegisterColumns(surface: Register, { sortBy, sortDir, onSort, hideCost = false }: SortProps) {
  const fieldsFor = useRegisterFields();
  const fields = fieldsFor(surface, hideCost);
  const { settings, visible, editor } = useColumnLayout(surface, fields);
  const combined = surface === 'sales-all' || surface === 'purchases-all';
  const fixed = visible.some(field => settings[field.key]?.width);
  const flexible = visible.some(field => !settings[field.key]?.width);
  const padding = 'px-3 py-2.5';
  const actionsWidth = 80;
  const totalWeight = visible.reduce((sum, field) => sum + (DEFAULT_COLUMN_WEIGHTS[field.key] ?? 14), 0) || 1;
  const autoMinWidth = visible.reduce((sum, field) => sum + (DEFAULT_COLUMN_MIN_PX[field.key] ?? 120), combined ? 0 : actionsWidth);
  const customMinWidth = visible.reduce((width, field) => width + (settings[field.key]?.width ?? (DEFAULT_COLUMN_MIN_PX[field.key] ?? 136)), combined ? 0 : actionsWidth);

  let tableStyle: { tableLayout: 'fixed'; minWidth: number; width: number | string } | undefined;

  if (fixed) {
    tableStyle = {
      tableLayout: 'fixed',
      minWidth: customMinWidth,
      width: combined && !flexible ? customMinWidth : '100%',
    };
  } else if (!combined) {
    tableStyle = { tableLayout: 'fixed', minWidth: autoMinWidth, width: '100%' };
  }

  const colgroup = (
    <colgroup className={combined ? 'max-lg:hidden' : undefined}>
      {visible.map(({ key }) => {
        if (fixed) {
          return <col key={key} style={{ width: settings[key]?.width }} />;
        }

        const pct = `${((DEFAULT_COLUMN_WEIGHTS[key] ?? 14) / totalWeight) * 100}%`;

        return <col key={key} style={{ width: pct }} />;
      })}
      {!combined && <col style={{ width: fixed && !flexible ? undefined : actionsWidth }} />}
    </colgroup>
  );

  return {
    editor,
    keys: visible.map(field => field.key),
    label: (key: string) => settings[key]?.label || undefined,
    hidden: (key: string) => !visible.some(field => field.key === key),
    span: visible.length + (combined ? 0 : 1),
    wrap: fixed
      ? '[&_td:not(:last-child)]:overflow-hidden [&_td:not(:last-child)]:text-ellipsis'
      : 'lg:table-fixed [&_td:not(:last-child)]:overflow-hidden [&_td:not(:last-child)]:text-ellipsis',
    style: tableStyle,
    widths: colgroup,
    headers: visible.map(({ key, label, align, sortable }) => {
      const customLabel = Boolean(settings[key]?.label);
      const name = settings[key]?.label || label;
      const wrapCls = customLabel ? ' whitespace-normal break-words leading-tight' : ' whitespace-nowrap overflow-hidden text-ellipsis';
      const className = padding + wrapCls;

      if (!onSort || sortable === false) {
        return <th key={key} title={name} data-allow-wrap={customLabel ? 'true' : undefined} className={className + (align === 'end' ? ' text-end' : ' text-start')}>{name}</th>;
      }

      return (
        <SortableHeader key={key} label={name} sortKey={key} activeSortBy={sortBy} activeSortDir={sortDir}
          align={align} allowWrap={customLabel} className={className} onSort={onSort} />
      );
    }),
  };
}
