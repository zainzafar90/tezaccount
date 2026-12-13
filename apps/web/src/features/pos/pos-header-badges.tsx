import { LayoutGrid, ListOrdered, Printer, RefreshCw, WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BranchPicker } from '../../app/branch-picker';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Select } from '../../components/ui/select';
import { PosShortcutsPopover } from './pos-shortcuts-popover';

export type PosWorkstationMode = 'rapid' | 'catalog';

export interface PosTaxSelectProps {
  taxRatePct: number;
  onTaxRateChange: (next: number) => void;
}

export function PosTaxSelect({ taxRatePct, onTaxRateChange }: PosTaxSelectProps) {
  const { t } = useTranslation('pos');

  return (
    <Select
      compact
      ariaLabel={t('page.taxRateLabel')}
      value={String(taxRatePct)}
      options={[
        { value: '0', label: t('page.tax.none') },
        { value: '18', label: t('page.tax.sales') },
        { value: '5', label: t('page.tax.reduced') },
      ]}
      className="w-32"
      onChange={(next) => onTaxRateChange(Number(next) || 0)}
    />
  );
}

export interface PosPageHeaderProps {
  showShortcuts: boolean;
  workstationMode?: PosWorkstationMode;
  onWorkstationModeChange?: (mode: PosWorkstationMode) => void;
  taxRatePct: number;
  isOffline: boolean;
  cartCount: number;
  offlineCount: number;
  isBusy: boolean;
  isSyncing: boolean;
  canReprint: boolean;
  onReprint: () => void;
  onTaxRateChange: (next: number) => void;
  onClearCart: () => void;
  onSync: () => void;
}

const MODE_ACTIVE_CLS = 'inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-[var(--ui-bg-base)] px-2.5 py-1 text-xs font-medium text-[var(--ui-fg-base)] shadow-[var(--ui-shadow-btn-neutral)] transition-colors';
const MODE_IDLE_CLS = 'inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-[var(--ui-fg-subtle)] transition-colors hover:text-[var(--ui-fg-base)]';

export function PosPageHeader({
  showShortcuts,
  workstationMode = 'rapid',
  onWorkstationModeChange,
  taxRatePct,
  isOffline,
  cartCount,
  offlineCount,
  isBusy,
  isSyncing,
  canReprint,
  onReprint,
  onTaxRateChange,
  onClearCart,
  onSync,
}: PosPageHeaderProps) {
  const { t } = useTranslation('pos');

  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-[var(--ui-border-base)] pb-2.5">
      <div className="flex min-w-0 flex-wrap items-center gap-2.5">
        <h1 className="text-[15px]/6 font-medium tracking-tight text-[var(--ui-fg-base)]">
          {t('page.title')}
        </h1>
        {showShortcuts && onWorkstationModeChange && (
          <div
            role="group"
            aria-label={t('page.modeAria')}
            data-pos-mode-switch={workstationMode}
            className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--ui-border-base)] bg-[var(--ui-bg-subtle)] p-0.5"
          >
            <button
              type="button"
              data-pos-mode-btn="rapid"
              aria-pressed={workstationMode === 'rapid'}
              onClick={() => onWorkstationModeChange('rapid')}
              className={workstationMode === 'rapid' ? MODE_ACTIVE_CLS : MODE_IDLE_CLS}
            >
              <ListOrdered className="size-3.5" />
              <span>{t('page.modeRapid')}</span>
            </button>
            <button
              type="button"
              data-pos-mode-btn="catalog"
              aria-pressed={workstationMode === 'catalog'}
              onClick={() => onWorkstationModeChange('catalog')}
              className={workstationMode === 'catalog' ? MODE_ACTIVE_CLS : MODE_IDLE_CLS}
            >
              <LayoutGrid className="size-3.5" />
              <span>{t('page.modeCatalog')}</span>
            </button>
          </div>
        )}
        <BranchPicker />
        {isOffline && (
          <Badge color="amber">
            <WifiOff className="size-3.5" />
            {t('page.offlineBadge')}
          </Badge>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <PosTaxSelect taxRatePct={taxRatePct} onTaxRateChange={onTaxRateChange} />
        {canReprint && (
          <Button size="sm" variant="outline" data-pos-reprint="true" onClick={onReprint}>
            <Printer className="size-4" />
            <span>{t('receipt.lastReceipt')}</span>
          </Button>
        )}
        {cartCount > 0 && (
          <Button size="sm" variant="outline" disabled={isBusy} onClick={onClearCart}>
            {t('page.clearCart')}
          </Button>
        )}
        {offlineCount > 0 && (
          <Button size="sm" disabled={isBusy || isSyncing} onClick={onSync}>
            <RefreshCw className="size-4" />
            <span>{t('page.syncQueue', { count: offlineCount })}</span>
          </Button>
        )}
        {showShortcuts && <PosShortcutsPopover />}
      </div>
    </div>
  );
}
