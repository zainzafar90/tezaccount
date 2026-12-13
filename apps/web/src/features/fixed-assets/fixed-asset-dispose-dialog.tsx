import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiErrorMessage } from '../../app/api-error-message';
import { formatDisplayCurrency } from '../../app/format-currency';
import { useLocale } from '../../app/locale-context';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { SheetDialog } from '../../components/ui/sheet-dialog';
import type { FixedAssetsOverviewDto } from './fixed-assets.api';
import { useFixedAssetsMutations } from './fixed-assets.queries';

export type FixedAssetRow = FixedAssetsOverviewDto['assets'][number];

export interface FixedAssetDisposeDialogProps {
  asset: FixedAssetRow;
  today: string;
  onClose: () => void;
}

export function FixedAssetDisposeDialog({ asset, today, onClose }: FixedAssetDisposeDialogProps) {
  const { t } = useTranslation(['fixed-assets', 'common']);
  const { currencyPrefix } = useLocale();
  const { dispose } = useFixedAssetsMutations();
  const [disposalDate, setDisposalDate] = useState(today);
  const [proceedsMajor, setProceedsMajor] = useState(String(asset.netBookValue));

  async function submitDispose(e: FormEvent) {
    e.preventDefault();

    try {
      const res = await dispose.mutateAsync({
        id: asset.id,
        body: { disposalDate: disposalDate || today, proceedsMajor: proceedsMajor.trim() || '0' },
      });

      toast.success(t('toast.disposed', { assetCode: res.asset.assetCode }));
      onClose();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  return (
    <SheetDialog
      isOpen
      onClose={onClose}
      title={t('disposeDialog.title', { assetCode: asset.assetCode, name: asset.name })}
      subtitle={t('disposeDialog.subtitle')}
      size="md"
    >
      <form className="space-y-4" onSubmit={(e) => void submitDispose(e)}>
        <div className="grid grid-cols-2 gap-3">
          <Input type="date" label={t('disposeDialog.date')} value={disposalDate} onChange={(e) => setDisposalDate(e.target.value)} required />
          <Input
            label={t('disposeDialog.proceeds', { currency: currencyPrefix })}
            value={proceedsMajor}
            onChange={(e) => setProceedsMajor(e.target.value)}
            isMono
            required
          />
        </div>
        <p className="rounded-lg bg-ui-bg-subtle px-3 py-2 font-mono-num text-xs text-ui-fg-subtle">
          {t('disposeDialog.currentNbv', { amount: formatDisplayCurrency(asset.netBookValue, currencyPrefix) })}
        </p>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button type="submit" variant="danger" disabled={dispose.isPending}>
            {dispose.isPending ? t('common:states.saving') : t('dispose')}
          </Button>
        </div>
      </form>
    </SheetDialog>
  );
}
