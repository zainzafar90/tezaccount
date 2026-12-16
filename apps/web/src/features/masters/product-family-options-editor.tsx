import { useState, type KeyboardEvent } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { MAX_FAMILY_OPTIONS, type ProductFamilyOption } from '@tezaccount/shared';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';

export interface ProductFamilyOptionsEditorProps {
  options: ProductFamilyOption[];
  onChange: (next: ProductFamilyOption[]) => void;
}

export function ProductFamilyOptionsEditor({ options, onChange }: ProductFamilyOptionsEditorProps) {
  const { t } = useTranslation('masters');
  const [drafts, setDrafts] = useState<Record<number, string>>({});

  function updateName(index: number, name: string) {
    onChange(options.map((opt, i) => (i === index ? { ...opt, name } : opt)));
  }

  function addValuesFromDraft(index: number) {
    const raw = (drafts[index] ?? '').trim();

    if (!raw) {
      return;
    }

    const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);

    if (parts.length === 0) {
      return;
    }

    onChange(options.map((opt, i) => {
      if (i !== index) {
        return opt;
      }

      const existing = new Set(opt.values.map((v) => v.toLowerCase()));
      const additions = parts.filter((p) => !existing.has(p.toLowerCase()));

      return { ...opt, values: [...opt.values, ...additions] };
    }));
    setDrafts((prev) => ({ ...prev, [index]: '' }));
  }

  function handleDraftKey(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      addValuesFromDraft(index);
    }
  }

  function removeValue(optIndex: number, valueIndex: number) {
    onChange(options.map((opt, i) =>
      i === optIndex ? { ...opt, values: opt.values.filter((_, vi) => vi !== valueIndex) } : opt
    ));
  }

  function addOption() {
    if (options.length >= MAX_FAMILY_OPTIONS) {
      return;
    }

    onChange([...options, { name: '', values: [] }]);
  }

  function removeOption(index: number) {
    if (options.length <= 1) {
      return;
    }

    onChange(options.filter((_, i) => i !== index));
  }

  return (
    <div className="space-y-3 rounded-lg border border-ui-border-base bg-ui-bg-subtle p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-ui-fg-base">{t('families.optionsHeading')}</p>
          <p className="text-xs text-ui-fg-subtle">{t('families.uomHint')}</p>
        </div>
        {options.length < MAX_FAMILY_OPTIONS && (
          <Button size="xs" variant="outline" onClick={addOption}>
            <Plus className="size-3.5" /> {t('families.addOption')}
          </Button>
        )}
      </div>

      <div className="space-y-3">
        {options.map((opt, idx) => (
          <div key={idx} className="space-y-2 rounded-md border border-ui-border-base bg-ui-bg-base p-2.5">
            <div className="flex items-end gap-2">
              <div className="w-40 shrink-0">
                <Input
                  label={t('families.optionNameLabel', { index: idx + 1 })}
                  value={opt.name}
                  maxLength={60}
                  placeholder={idx === 0 ? 'Size' : 'Color'}
                  onChange={(e) => updateName(idx, e.target.value)}
                />
              </div>
              <div className="flex flex-1 items-end gap-1.5">
                <div className="flex-1">
                  <Input
                    label={t('families.optionValuesLabel')}
                    value={drafts[idx] ?? ''}
                    maxLength={120}
                    placeholder={t('families.optionValuesPlaceholder')}
                    onChange={(e) => setDrafts((prev) => ({ ...prev, [idx]: e.target.value }))}
                    onKeyDown={(e) => handleDraftKey(idx, e)}
                  />
                </div>
                <Button size="sm" variant="outline" onClick={() => addValuesFromDraft(idx)}>
                  {t('families.addValueBtn')}
                </Button>
              </div>
              {options.length > 1 && (
                <Button size="sm" variant="ghost" aria-label={t('families.removeOption')} onClick={() => removeOption(idx)}>
                  <Trash2 className="size-4 text-ui-fg-muted" />
                </Button>
              )}
            </div>

            {opt.values.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {opt.values.map((val, vi) => (
                  <span key={val} className="inline-flex items-center gap-1 rounded-md bg-ui-tag-neutral-bg px-2 py-0.5 text-xs font-medium text-ui-fg-base">
                    <span>{val}</span>
                    <button
                      type="button"
                      aria-label={t('families.removeValueAria', { value: val })}
                      onClick={() => removeValue(idx, vi)}
                      className="cursor-pointer text-ui-fg-muted hover:text-ui-fg-base"
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
