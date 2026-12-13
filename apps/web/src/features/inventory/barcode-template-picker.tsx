import type { BarcodeTemplate } from '@tezaccount/shared';
import { useTranslation } from 'react-i18next';
import { useUrlParam } from '../../app/url-state';
import { Button } from '../../components/ui/button';
import { ContainerSection } from '../../components/ui/container';
import { Select } from '../../components/ui/select';
import { BarcodeTemplateEditor } from './barcode-template-editor';

interface PickerProps {
  templates: BarcodeTemplate[];
  selected: string;
  canEdit: boolean;
  onSelect: (value: string) => void;
}

export function BarcodeTemplatePicker({ templates, selected, canEdit, onSelect }: PickerProps) {
  const { t } = useTranslation('inventory');
  const [editor, setEditor] = useUrlParam('barcodeEditor', '');
  const existing = templates.find(row => row.id === selected);
  const options = [
    { value: '', label: t('barcodeTemplate.standard') },
    ...templates.map(row => ({ value: row.id, label: row.name })),
  ];

  return (
    <ContainerSection className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 grow basis-64">
          <Select label={t('barcodeTemplate.choose')} value={selected} options={options} onChange={onSelect} />
        </div>
        {canEdit && existing && <Button size="sm" onClick={() => setEditor('edit')}>{t('barcodeTemplate.edit')}</Button>}
        {canEdit && templates.length < 20 && <Button size="sm" onClick={() => setEditor('1')}>{t('barcodeTemplate.new')}</Button>}
      </div>
      {selected && !existing && <p role="alert" className="text-sm text-ui-fg-error">{t('barcodeTemplate.missing')}</p>}
      <p className="text-sm text-ui-fg-subtle">{t('barcodeTemplate.scope')}</p>
      {canEdit && (editor === '1' || editor === 'edit') && (
        <BarcodeTemplateEditor templates={templates} editingId={editor === 'edit' ? selected : undefined} onClose={id => {
          setEditor('');

          if (id !== undefined) {
            onSelect(id);
          }
        }} />
      )}
    </ContainerSection>
  );
}
