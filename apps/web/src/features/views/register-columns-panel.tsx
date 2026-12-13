import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SECTION_LABELS } from '../../app/section-labels';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Container, ContainerHeader, ContainerSection } from '../../components/ui/container';
import { FIELD_LABEL } from '../../components/ui/field-styles';
import { MultiSelect, summarizeSelection } from '../../components/ui/multi-select';
import { Select } from '../../components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../components/ui/table';
import { TableContainer } from '../../components/ui/table-container';
import { canViewPurchaseAmounts } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';
import { useColumnLayout } from './register-columns';
import { allowedRegisters, sectionOf, useRegisterFields, type RegisterField } from './register-fields';
import type { Register } from './view-preferences';

interface RegisterSummaryProps {
  surface: Register;
  title: string;
  fields: RegisterField[];
  labels: string[];
  visibility: string;
}

function RegisterSummary({ surface, title, fields, labels, visibility }: RegisterSummaryProps) {
  const { t } = useTranslation('ui');
  const { editor, settings } = useColumnLayout(surface, fields);
  const rows = fields.filter(({ key, label }) => {
    const hidden = settings[key]?.hidden ?? false;

    return (!labels.length || labels.includes(label)) && (!visibility || (visibility === 'hidden') === hidden);
  });

  if (!rows.length) {
    return null;
  }

  return (
    <Container aria-label={title}>
      <ContainerHeader title={title} actions={editor} />
      <TableContainer flush>
        <Table>
          <TableHead>
            <tr>
              <TableHeaderCell className="min-w-44">{t('views.field')}</TableHeaderCell>
              <TableHeaderCell className="min-w-40">{t('views.customLabel')}</TableHeaderCell>
              <TableHeaderCell align="end" className="w-32">{t('views.customWidth')}</TableHeaderCell>
            </tr>
          </TableHead>
          <TableBody>
            {rows.map(({ key, label }) => (
              <TableRow key={key}>
                <th scope="row" className="h-12 px-4 py-2 ps-6 text-start text-sm font-medium text-ui-fg-base">
                  <span className="inline-flex items-center gap-2">
                    {label}
                    {settings[key]?.hidden && <Badge>{t('views.hidden')}</Badge>}
                  </span>
                </th>
                <TableCell className="max-w-80 truncate" title={settings[key]?.label || undefined}>
                  {settings[key]?.label || '—'}
                </TableCell>
                <TableCell isNumeric>{settings[key]?.width ?? t('views.auto')}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Container>
  );
}

export function RegisterColumnsPanel() {
  const { t } = useTranslation(['ui', 'nav', 'settings']);
  const { t: nav } = useTranslation('nav');
  const { data: session } = useSessionQuery();
  const fieldsFor = useRegisterFields();
  const [modules, setModules] = useState<string[]>([]);
  const [fields, setFields] = useState<string[]>([]);
  const [visibility, setVisibility] = useState('');
  const hideCost = !canViewPurchaseAmounts(session);
  const allowed = allowedRegisters(session).map(surface => ({
    value: surface, label: nav(SECTION_LABELS[sectionOf(surface)].titleKey),
    fields: fieldsFor(surface, hideCost),
  }));
  const selected = modules.filter(value => allowed.some(module => module.value === value));
  const registers = allowed.filter(module => !selected.length || selected.includes(module.value));
  const names = [...new Set(registers.flatMap(module => module.fields.map(field => field.label)))].sort();
  const labels = fields.filter(value => names.includes(value));
  const clearLabel = t('nav:trade.clear');
  const countLabel = (count: number) => t('nav:trade.selected', { count });
  const visibilityOptions = [
    { value: '', label: t('views.all') }, { value: 'visible', label: t('views.shown') }, { value: 'hidden', label: t('views.hidden') },
  ];
  const visibilityLabel = visibilityOptions.find(option => option.value === visibility)?.label;
  const fieldOptions = names.map(value => ({ value, label: value }));
  const registerLabel = summarizeSelection(selected, allowed, t('views.allModules'), countLabel);
  const fieldLabel = summarizeSelection(labels, fieldOptions, t('views.allFields'), countLabel);

  function reset() {
    setModules([]);
    setFields([]);
    setVisibility('');
  }

  return (
    <div className="flex flex-col gap-y-2">
      <Container>
        <ContainerHeader title={t('settings:hub.tabs.columns')} subtitle={t('views.local')} />
        <ContainerSection className="grid items-end gap-3 sm:grid-cols-[repeat(3,minmax(0,1fr))_auto]">
          <Select label={t('views.visibility')} value={visibility} onChange={setVisibility} clearable={false}
            ariaLabel={t('views.visibility') + ' ' + visibilityLabel} options={visibilityOptions} />
          <div className="flex min-w-0 flex-col gap-1.5">
            <p className={FIELD_LABEL}>{t('views.modules')}</p>
            <MultiSelect ariaLabel={t('views.modules') + ' ' + registerLabel} allLabel={t('views.allModules')} value={selected} options={allowed}
              countLabel={countLabel} clearLabel={clearLabel} onChange={setModules} />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <p className={FIELD_LABEL}>{t('views.fields')}</p>
            <MultiSelect ariaLabel={t('views.fields') + ' ' + fieldLabel} allLabel={t('views.allFields')} value={labels}
              options={fieldOptions} countLabel={countLabel} clearLabel={clearLabel} onChange={setFields} />
          </div>
          <Button variant="ghost" size="sm" onClick={reset}>{clearLabel}</Button>
        </ContainerSection>
      </Container>
      <div className="flex flex-col gap-y-2">
        {registers.map(({ value, label, fields }) => (
          <RegisterSummary key={value} surface={value} fields={fields} title={label} labels={labels} visibility={visibility} />
        ))}
        <p role="status" className="hidden rounded-lg bg-ui-bg-base px-6 py-10 text-center text-sm text-ui-fg-muted shadow-elevation-card-rest only:block">{t('views.noMatches')}</p>
      </div>
    </div>
  );
}
