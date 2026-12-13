import { Lock, Play, Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { useReportLabels } from './report-labels';
import type { ReportEngineItem } from './reports.types';

export interface ReportEngineRowProps {
  engine: ReportEngineItem;
  favouriteSet: Set<string>;
  onRunEngine: (engine: ReportEngineItem, preset?: string) => void;
  onToggleStar: (reportKey: string) => void;
}

const CHIP_BUTTON = 'flex h-full cursor-pointer items-center rounded-md outline-none focus-visible:shadow-borders-focus';

export function ReportEngineRow({ engine, favouriteSet, onRunEngine, onToggleStar }: ReportEngineRowProps) {
  const { t } = useTranslation('reports');
  const labels = useReportLabels();
  const requires = t('engineRow.requires', { plan: labels.planLabel(engine.planRequired) });

  return (
    <div className="px-4 py-4 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-medium text-ui-fg-base">{labels.engineName(engine)}</h3>
            <Badge color="zinc" className="font-mono-num">
              {t('engineRow.presets', { count: engine.presetCount })}
            </Badge>
            {engine.supportsCashBasis && <Badge color="sky">{t('engineRow.accrualCash')}</Badge>}
          </div>
          <p className="mt-1 text-sm text-ui-fg-subtle">{labels.engineDescription(engine)}</p>
        </div>
        {engine.entitled ? (
          <Button size="xs" variant="outline" onClick={() => onRunEngine(engine)}>
            <Play className="size-3" /> {t('engineRow.run')}
          </Button>
        ) : (
          <Badge color="amber">
            <Lock className="size-3" /> {requires}
          </Badge>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {engine.samplePresets.map((preset) => {
          const reportKey = `${engine.id}:${preset}`;
          const isStarred = favouriteSet.has(reportKey);
          const presetLabel = labels.presetLabel(engine.id, preset);

          return (
            <div key={preset} className="inline-flex h-7 items-center rounded-md bg-ui-bg-component shadow-borders-base">
              <button
                type="button"
                onClick={() => onToggleStar(reportKey)}
                aria-label={t('engineRow.toggleFavourite', { preset: presetLabel })}
                className={`${CHIP_BUTTON} ps-2 pe-1 text-ui-fg-muted hover:text-amber-500`}
              >
                <Star className={isStarred ? 'size-3 fill-amber-400 text-amber-500' : 'size-3'} />
              </button>
              <button
                type="button"
                disabled={!engine.entitled}
                title={engine.entitled ? undefined : requires}
                onClick={() => onRunEngine(engine, preset)}
                className={`${CHIP_BUTTON} ps-1 pe-2 text-xs text-ui-fg-subtle hover:text-ui-fg-base disabled:cursor-not-allowed disabled:text-ui-fg-disabled`}
              >
                {presetLabel}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
