import { LayoutGrid, ListOrdered, Printer, RefreshCw, WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BranchPicker } from '../../app/branch-picker';
import { formatDisplayDate } from '../../app/format-date';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { useDateFormat } from '../../components/ui/date-text';
import { Select } from '../../components/ui/select';
import { memberToSearchProductHit, type MatrixLinePick } from '../masters/family-matrix-grid';
import type { SearchProductHit } from '../masters/masters-search.api';
import { ProductFamilyMatrixAdderButton } from '../masters/product-family-matrix-adder';
import { orderRevisionFingerprint, type QueuedPosOrder } from './pos-offline-queue';
import { PosShortcutsPopover } from './pos-shortcuts-popover';

export type PosWorkstationMode = 'rapid' | 'catalog';

export interface PosPageHeaderProps {
  showShortcuts: boolean; workstationMode?: PosWorkstationMode; onWorkstationModeChange?: (mode: PosWorkstationMode) => void;
  taxRatePct: number; isOffline: boolean; cartCount: number; offlineCount: number; isBusy: boolean; isSyncing: boolean; canReprint: boolean;
  onReprint: () => void; onTaxRateChange: (next: number) => void; onClearCart: () => void; onSync: () => void;
  onAddMatrixProduct?: (prod: SearchProductHit, qty: number) => boolean | void;
}

export interface PosQueueAttentionProps {
  items: QueuedPosOrder[]; legacyItems: QueuedPosOrder[];
  onReview: (clientOfflineId: string) => void;
  onDiscard: (clientOfflineId: string, expectedFingerprint: string) => void;
  onAdoptLegacy: (clientOfflineId: string) => void;
  onDiscardLegacy: (clientOfflineId: string) => void;
}

const POS_ENTRY_MODE_KEY = 'tezaccount_pos_entry_mode';
const MODE_BTN_CLS = 'inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors';
const MODE_ACTIVE_CLS = `${MODE_BTN_CLS} bg-[var(--ui-bg-base)] text-[var(--ui-fg-base)] shadow-[var(--ui-shadow-btn-neutral)]`;
const MODE_IDLE_CLS = `${MODE_BTN_CLS} text-[var(--ui-fg-subtle)] hover:text-[var(--ui-fg-base)]`;
const MODES = [{ mode: 'rapid', Icon: ListOrdered }, { mode: 'catalog', Icon: LayoutGrid }] as const;

export function readPosEntryMode(): PosWorkstationMode {
  try {
    const stored = typeof window === 'undefined' ? null : window.localStorage.getItem(POS_ENTRY_MODE_KEY);

    if (stored === 'rapid' || stored === 'catalog') {
      return stored;
    }

    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) {
      return 'catalog';
    }
  } catch {
    /* Private mode blocks storage */
  }

  return 'rapid';
}

export function writePosEntryMode(mode: PosWorkstationMode): void {
  try {
    window.localStorage.setItem(POS_ENTRY_MODE_KEY, mode);
  } catch {
    /* Private mode blocks storage */
  }
}

function confirmThen(message: string, run: () => void) {
  if (window.confirm(message)) {
    run();
  }
}

export function PosPageHeader(props: PosPageHeaderProps) {
  const { showShortcuts, workstationMode = 'rapid', onWorkstationModeChange, isBusy, offlineCount } = props;
  const { t } = useTranslation('pos');

  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-[var(--ui-border-base)] pb-2.5">
      <div className="flex min-w-0 flex-wrap items-center gap-2.5">
        <h1 className="text-[15px]/6 font-medium tracking-tight text-[var(--ui-fg-base)]">{t('page.title')}</h1>
        {showShortcuts && onWorkstationModeChange && (
          <div
            role="group" aria-label={t('page.modeAria')} data-pos-mode-switch={workstationMode}
            className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--ui-border-base)] bg-[var(--ui-bg-subtle)] p-0.5"
          >
            {MODES.map(({ mode, Icon }) => (
              <button
                key={mode} type="button" data-pos-mode-btn={mode} aria-pressed={workstationMode === mode}
                onClick={() => onWorkstationModeChange(mode)} className={workstationMode === mode ? MODE_ACTIVE_CLS : MODE_IDLE_CLS}
              >
                <Icon className="size-3.5" />
                <span>{mode === 'rapid' ? t('page.modeRapid') : t('page.modeCatalog')}</span>
              </button>
            ))}
          </div>
        )}
        <BranchPicker />
        {props.isOffline && (
          <Badge color="amber">
            <WifiOff className="size-3.5" />
            {t('page.offlineBadge')}
          </Badge>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {props.onAddMatrixProduct && (
          <ProductFamilyMatrixAdderButton
            mode="sale"
            disabled={isBusy || props.isOffline}
            onAddRows={(picks: MatrixLinePick[]) => {
              for (const pick of picks) {
                props.onAddMatrixProduct?.(memberToSearchProductHit(pick.member, pick.familyName), pick.qty);
              }
            }}
          />
        )}
        <Select
          compact ariaLabel={t('page.taxRateLabel')} value={String(props.taxRatePct)} className="w-32"
          options={[{ value: '0', label: t('page.tax.none') }, { value: '18', label: t('page.tax.sales') }, { value: '5', label: t('page.tax.reduced') }]}
          onChange={(next) => props.onTaxRateChange(Number(next) || 0)}
        />
        {props.canReprint && (
          <Button size="sm" variant="outline" data-pos-reprint="true" onClick={props.onReprint}>
            <Printer className="size-4" />
            <span>{t('receipt.lastReceipt')}</span>
          </Button>
        )}
        {props.cartCount > 0 && (
          <Button size="sm" variant="outline" disabled={isBusy} onClick={props.onClearCart}>
            {t('page.clearCart')}
          </Button>
        )}
        {offlineCount > 0 && (
          <Button size="sm" disabled={isBusy || props.isSyncing} onClick={props.onSync}>
            <RefreshCw className="size-4" />
            <span>{t('page.syncQueue', { count: offlineCount })}</span>
          </Button>
        )}
        {showShortcuts && <PosShortcutsPopover />}
      </div>
    </div>
  );
}

export function PosQueueAttention({ items, legacyItems, onReview, onDiscard, onAdoptLegacy, onDiscardLegacy }: PosQueueAttentionProps) {
  const { t } = useTranslation('pos');
  const dateFormat = useDateFormat();
  const failed = items.filter((item) => item.failedMessage);
  const count = failed.length + legacyItems.length;

  if (count === 0) {
    return null;
  }

  return (
    <div role="alert" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-500/40 dark:bg-amber-500/10">
      <p className="font-semibold">{t('attention.heading', { count })}</p>
      <ul className="space-y-2">
        {failed.map((item) => (
          <li key={item.clientOfflineId} className="flex items-center justify-between gap-3">
            <span>
              {item.payload.lines.length} · {item.failedMessage}
            </span>
            {item.reviewPrices && (
              <Button size="sm" variant="primary" onClick={() => onReview(item.clientOfflineId)}>
                {t('attention.reviewPrices')}
              </Button>
            )}
            <Button
              size="sm" variant="outline"
              onClick={() => {
                const expectedFp = orderRevisionFingerprint(item);

                confirmThen(t('attention.confirmDiscard'), () => onDiscard(item.clientOfflineId, expectedFp));
              }}
            >
              {t('attention.discard')}
            </Button>
          </li>
        ))}
        {legacyItems.map((item) => (
          <li key={item.clientOfflineId} className="flex flex-wrap items-center justify-between gap-3">
            <span>
              {t('attention.older', { date: formatDisplayDate(item.payload.saleDate, dateFormat), count: item.payload.lines.length, total: item.summaryTotal })}
            </span>
            <span className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => confirmThen(t('attention.confirmSync'), () => onAdoptLegacy(item.clientOfflineId))}>
                {t('attention.syncHere')}
              </Button>
              <Button size="sm" variant="outline" onClick={() => confirmThen(t('attention.confirmDiscard'), () => onDiscardLegacy(item.clientOfflineId))}>
                {t('attention.discard')}
              </Button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
