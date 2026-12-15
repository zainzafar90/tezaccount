import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Upload } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Select } from '../../components/ui/select';
import { DATASET_LABEL_KEYS, DATED_DATASETS, SAMPLE_CSV, summariseImportTotals } from './octal-import-datasets';
import type { ImportBatchResult } from './platform.queries';

interface OctalImportConfirmProps {
  rowCount: number;
  totals: string | null;
  isSubmitting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

function OctalImportConfirm({ rowCount, totals, isSubmitting, onConfirm, onCancel }: OctalImportConfirmProps) {
  const { t } = useTranslation(['platform', 'common']);

  return (
    <div role="alertdialog" aria-label={t('octal.confirm.title')} className="space-y-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs">
      <p className="font-semibold text-ui-fg-base">
        {t(totals ? 'octal.confirm.messageTotals' : 'octal.confirm.message', { count: rowCount, totals })}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" disabled={isSubmitting} onClick={onCancel}>
          {t('common:actions.cancel')}
        </Button>
        <Button variant="primary" disabled={isSubmitting} onClick={onConfirm}>
          {isSubmitting ? t('octal.importing') : t('octal.confirm.action')}
        </Button>
      </div>
    </div>
  );
}

export interface OctalImportDrawerProps {
  isSubmitting: boolean;
  lastResult?: ImportBatchResult | null;
  onRunImport: (payload: Record<string, unknown> & { idempotencyKey?: string }) => void;
}

export function OctalImportDrawer({ isSubmitting, lastResult, onRunImport }: OctalImportDrawerProps) {
  const { t } = useTranslation('platform');
  const datasetOptions = Object.entries(DATASET_LABEL_KEYS).map(([value, key]) => ({ value, label: t(key) }));
  const [entityType, setEntityType] = useState('customers');
  const [entryDate, setEntryDate] = useState('');
  const [csvText, setCsvText] = useState('');
  const [fileName, setFileName] = useState('');
  const [validatedKey, setValidatedKey] = useState('');
  const [isConfirming, setIsConfirming] = useState(false);
  const commitKeyRef = useRef<string>(crypto.randomUUID());
  const pendingKeyRef = useRef('');
  const needsDate = DATED_DATASETS.has(entityType);
  const payloadKey = `${entityType}|${needsDate ? entryDate : ''}|${csvText}`;
  const isReady = csvText.trim().length >= 3 && (!needsDate || entryDate !== '');
  const isValidated = isReady && validatedKey === payloadKey;
  const basePayload = { entityType, sourceFormat: 'octal_csv', entryDate: needsDate ? entryDate : undefined, csvText };

  useEffect(() => {
    const passed = Boolean(lastResult?.dryRun) && lastResult?.errors.length === 0 && (lastResult?.importedRows ?? 0) > 0;

    if (passed && pendingKeyRef.current) {
      setValidatedKey(pendingKeyRef.current);
      pendingKeyRef.current = '';
    }
  }, [lastResult]);

  function resetKey() {
    commitKeyRef.current = crypto.randomUUID();
  }

  function handleEntityChange(next: string) {
    setEntityType(next);
    setCsvText('');
    setFileName('');
    resetKey();
  }

  function handleFileUpload(file: File | null) {
    if (!file) {
      return;
    }

    setFileName(file.name);
    resetKey();
    void file.text().then((text) => setCsvText(text));
  }

  function handleValidate() {
    pendingKeyRef.current = payloadKey;
    setValidatedKey('');
    setIsConfirming(false);
    onRunImport({ ...basePayload, dryRun: true });
  }

  function handleConfirm() {
    onRunImport({ ...basePayload, dryRun: false, idempotencyKey: commitKeyRef.current });
    setValidatedKey('');
    setIsConfirming(false);
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="text-xs font-medium text-ui-fg-subtle">{t('octal.datasetType')}</label>
          <Select value={entityType} onChange={handleEntityChange} options={datasetOptions} />
        </div>
        {needsDate && (
          <div>
            <label className="text-xs font-medium text-ui-fg-subtle">{t('octal.cutoverDate')}</label>
            <Input type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} className="mt-1" />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-ui-border-strong bg-ui-bg-subtle px-3 py-2.5">
        <div className="text-xs text-ui-fg-subtle">
          {fileName ? t('octal.loadedFile', { name: fileName }) : t('octal.uploadHint')}
        </div>
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-ui-border-strong bg-ui-bg-base px-2.5 py-1 text-xs font-semibold text-ui-fg-base hover:bg-ui-bg-base-hover">
          <Upload className="size-3.5" /> {t('octal.chooseFile')}
          <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => handleFileUpload(e.target.files?.[0] ?? null)} />
        </label>
      </div>

      <div>
        <label className="text-xs font-medium text-ui-fg-subtle">{t('octal.csvContent')}</label>
        <textarea
          rows={6}
          value={csvText}
          placeholder={SAMPLE_CSV[entityType] ?? ''}
          onChange={(e) => {
            setCsvText(e.target.value);
            resetKey();
          }}
          className="font-mono-num mt-1 w-full rounded-lg border border-ui-border-strong bg-ui-bg-base p-2.5 text-xs text-ui-fg-base placeholder:text-ui-fg-muted"
        />
      </div>

      {lastResult && (
        <div className="rounded-lg border border-ui-border-base bg-ui-bg-subtle p-3 text-xs">
          <p className="font-semibold text-ui-fg-base">
            {t(lastResult.dryRun ? 'octal.summary.dryRun' : 'octal.summary.import', {
              imported: lastResult.importedRows,
              count: lastResult.totalRows,
              skipped: lastResult.skippedRows,
            })}
          </p>
          {lastResult.errors.length > 0 && (
            <div className="mt-2 max-h-36 overflow-y-auto rounded border border-rose-500/20 bg-rose-500/5 p-2">
              {lastResult.errors.slice(0, 30).map((err) => (
                <p key={`${err.row}-${err.reason}`} className="text-xs text-rose-700 dark:text-rose-300">
                  {t('octal.rowError', { row: err.row, reason: err.reason })}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {isConfirming && isValidated ? (
        <OctalImportConfirm
          rowCount={lastResult?.importedRows ?? 0}
          totals={summariseImportTotals(entityType, csvText)}
          isSubmitting={isSubmitting}
          onConfirm={handleConfirm}
          onCancel={() => setIsConfirming(false)}
        />
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" disabled={isSubmitting || !isReady} onClick={handleValidate}>
            {t('octal.validate')}
          </Button>
          <Button variant="primary" disabled={isSubmitting || !isValidated} onClick={() => setIsConfirming(true)}>
            {isSubmitting ? t('octal.importing') : t('octal.commit')}
          </Button>
        </div>
      )}
    </div>
  );
}
